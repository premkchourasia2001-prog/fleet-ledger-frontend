const BASE_URL_KEY = 'fleet_ledger_base_url';
const TOKEN_KEY = 'fleet_ledger_token';
const USER_KEY = 'fleet_ledger_user';

export const DEFAULT_BASE_URL =
  typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL)
    : '';

export const UNAUTHORIZED_EVENT = 'fleet-ledger:unauthorized';

const UNAUTHORIZED_DEDUP_MS = 1500;
let lastUnauthorizedAt = 0;

function hasLocalStorage() {
  try {
    return typeof localStorage !== 'undefined' && localStorage !== null;
  } catch {
    return false;
  }
}

function safeStorageGet(key) {
  if (!hasLocalStorage()) return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function safeStorageSet(key, value) {
  if (!hasLocalStorage()) return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage quota / privacy mode errors
  }
}

function safeStorageRemove(key) {
  if (!hasLocalStorage()) return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Ignore storage errors
  }
}

function normalizeBaseUrl(raw) {
  return String(raw ?? '').trim().replace(/\/+$/, '');
}

function encodeSegment(value) {
  return encodeURIComponent(String(value ?? '').trim());
}

function buildQuery(params = {}) {
  const search = new URLSearchParams();
  Object.entries(params || {}).forEach(([k, v]) => {
    if (v === undefined || v === null) return;
    if (Array.isArray(v)) {
      v.forEach((item) => {
        if (item !== undefined && item !== null && String(item).trim() !== '') {
          search.append(k, String(item));
        }
      });
      return;
    }
    if (String(v).trim() !== '') {
      search.set(k, String(v));
    }
  });
  const qs = search.toString();
  return qs ? `?${qs}` : '';
}

function normalizeApiPath(path) {
  const raw = String(path || '').trim();
  if (!raw) return '/';
  return raw.startsWith('/') ? raw : `/${raw}`;
}

export function getBaseUrl() {
  const stored = safeStorageGet(BASE_URL_KEY);
  const candidate = stored !== null && stored !== '' ? stored : DEFAULT_BASE_URL;
  return normalizeBaseUrl(candidate);
}

export function setBaseUrl(url) {
  const clean = normalizeBaseUrl(url);
  safeStorageSet(BASE_URL_KEY, clean);
  return clean;
}

export function clearStoredBaseUrl() {
  safeStorageRemove(BASE_URL_KEY);
}

export function stripBearer(token) {
  return String(token || '').replace(/^Bearer\s+/i, '').trim();
}

export function getToken() {
  const raw = safeStorageGet(TOKEN_KEY) || '';
  return stripBearer(raw);
}

export function setSession(token, user) {
  const cleanToken = stripBearer(token);
  if (cleanToken) {
    safeStorageSet(TOKEN_KEY, cleanToken);
    lastUnauthorizedAt = 0;
  }
  if (user !== undefined && user !== null) {
    safeStorageSet(USER_KEY, JSON.stringify(user));
  }
}

export function getStoredUser() {
  const raw = safeStorageGet(USER_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function clearSession() {
  safeStorageRemove(TOKEN_KEY);
  safeStorageRemove(USER_KEY);
  safeStorageRemove('token');
  safeStorageRemove('jwt');
}

export function resolveApiUrl(path) {
  const val = String(path || '').trim();
  if (!val) return '';
  if (val.startsWith('data:') || val.startsWith('blob:') || /^https?:\/\//i.test(val)) {
    return val;
  }
  if (val.startsWith('//')) {
    const proto = typeof window !== 'undefined' ? window.location.protocol : 'https:';
    return `${proto}${val}`;
  }
  const base = getBaseUrl();
  const normalizedPath = normalizeApiPath(val);
  return base ? `${base}${normalizedPath}` : normalizedPath;
}

function buildWsUrl(path) {
  const normalizedPath = normalizeApiPath(path);
  if (/^wss?:\/\//i.test(normalizedPath)) {
    return normalizedPath;
  }
  const base = getBaseUrl() || (typeof window !== 'undefined' ? window.location.origin : '');
  const cleanBase = normalizeBaseUrl(base);
  const wsBase = cleanBase.startsWith('https://')
    ? cleanBase.replace(/^https:\/\//i, 'wss://')
    : cleanBase.startsWith('http://')
    ? cleanBase.replace(/^http:\/\//i, 'ws://')
    : cleanBase;
  return `${wsBase}${normalizedPath}`;
}

function notifyUnauthorized(path, status, hadToken = true) {
  if (hadToken) {
    clearSession();
  }

  const now = Date.now();
  if (now - lastUnauthorizedAt < UNAUTHORIZED_DEDUP_MS) {
    return;
  }
  lastUnauthorizedAt = now;

  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(
      new CustomEvent(UNAUTHORIZED_EVENT, {
        detail: { path, status, hadToken },
      })
    );
  }
}

function createTimeoutSignal(externalSignal, timeoutMs) {
  if (typeof AbortController === 'undefined') {
    return { signal: externalSignal, cleanup: () => {}, didTimeout: () => false };
  }

  const controller = new AbortController();
  let timedOut = false;
  let timer = null;

  const onAbort = () => controller.abort(externalSignal?.reason);
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort(externalSignal.reason);
    } else {
      externalSignal.addEventListener('abort', onAbort, { once: true });
    }
  }

  if (timeoutMs > 0) {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort(new DOMException('Request timed out', 'TimeoutError'));
    }, timeoutMs);
  }

  return {
    signal: controller.signal,
    didTimeout: () => timedOut,
    cleanup: () => {
      if (timer) clearTimeout(timer);
      if (externalSignal) externalSignal.removeEventListener('abort', onAbort);
    },
  };
}

function isFormDataBody(body) {
  return typeof FormData !== 'undefined' && body instanceof FormData;
}

function isBinaryBody(body) {
  return (
    (typeof Blob !== 'undefined' && body instanceof Blob) ||
    (typeof ArrayBuffer !== 'undefined' &&
      (body instanceof ArrayBuffer || ArrayBuffer.isView(body))) ||
    (typeof URLSearchParams !== 'undefined' && body instanceof URLSearchParams)
  );
}

function parseResponseBody(rawText, contentType) {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  const looksJson =
    contentType.toLowerCase().includes('application/json') ||
    trimmed.startsWith('{') ||
    trimmed.startsWith('[');

  if (!looksJson) return rawText;
  try {
    return JSON.parse(rawText);
  } catch {
    return rawText;
  }
}

function extractErrorMessage(data, fallback = 'Request failed') {
  if (data && typeof data === 'object') {
    return data.error || data.message || data.detail || fallback;
  }
  if (typeof data === 'string' && data.trim()) {
    return data.trim();
  }
  return fallback;
}

function shouldTriggerUnauthorized(status, normalizedPath) {
  if (status !== 401) return false;
  return (
    !normalizedPath.startsWith('/api/auth/login') &&
    !normalizedPath.startsWith('/api/auth/register')
  );
}

export async function apiRequest(
  path,
  {
    method = 'GET',
    body,
    headers = {},
    timeoutMs = 20000,
    credentials = 'same-origin',
    cache,
    signal,
  } = {}
) {
  const normalizedPath = normalizeApiPath(path);
  const url = resolveApiUrl(normalizedPath);
  const token = getToken();
  const hadToken = Boolean(token);

  const formData = isFormDataBody(body);
  const binary = isBinaryBody(body);

  const finalHeaders = Object.fromEntries(
    Object.entries(headers || {}).filter(([, v]) => v !== undefined && v !== null)
  );

  if (token && !finalHeaders.Authorization && !finalHeaders.authorization) {
    finalHeaders.Authorization = `Bearer ${token}`;
  }

  if (formData) {
    delete finalHeaders['Content-Type'];
    delete finalHeaders['content-type'];
  } else if (
    body !== undefined &&
    !binary &&
    !finalHeaders['Content-Type'] &&
    !finalHeaders['content-type']
  ) {
    finalHeaders['Content-Type'] = 'application/json';
  }

  const { signal: effectiveSignal, cleanup, didTimeout } = createTimeoutSignal(signal, timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      method,
      headers: finalHeaders,
      credentials,
      ...(cache ? { cache } : {}),
      signal: effectiveSignal,
      body:
        body === undefined
          ? undefined
          : formData || binary || typeof body === 'string'
          ? body
          : JSON.stringify(body),
    });
  } catch (err) {
    if (didTimeout() || err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      const timeoutErr = new Error(
        didTimeout()
          ? `[TIMEOUT] Request to ${normalizedPath} timed out`
          : `[ABORTED] Request to ${normalizedPath} was cancelled`
      );
      timeoutErr.status = didTimeout() ? 408 : 0;
      timeoutErr.code = didTimeout() ? 'TIMEOUT' : 'ABORTED';
      throw timeoutErr;
    }
    throw err;
  } finally {
    cleanup();
  }

  const rawText = await res.text();
  const contentType = res.headers.get('content-type') || '';
  const data = parseResponseBody(rawText, contentType);

  if (!res.ok) {
    if (shouldTriggerUnauthorized(res.status, normalizedPath)) {
      notifyUnauthorized(normalizedPath, res.status, hadToken);
    }
    const msg = extractErrorMessage(data, 'Request failed');
    const err = new Error(`[${res.status}] ${msg}`);
    err.status = res.status;
    err.data = data;
    throw err;
  }

  return data;
}

async function fetchAuthenticatedBinary(
  pathOrUrl,
  {
    signal,
    timeoutMs = 15000,
    credentials = 'same-origin',
    allowedTypes = null,
    errorMessage = 'Binary request failed',
  } = {}
) {
  const url = resolveApiUrl(pathOrUrl);
  if (!url) {
    const err = new Error('Missing media path');
    err.status = 400;
    throw err;
  }

  if (url.startsWith('data:') || url.startsWith('blob:')) {
    const res = await fetch(url, { signal });
    return res.blob();
  }

  const token = getToken();
  const hadToken = Boolean(token);
  const { signal: effectiveSignal, cleanup, didTimeout } = createTimeoutSignal(signal, timeoutMs);

  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      credentials,
      signal: effectiveSignal,
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    });
  } catch (err) {
    if (didTimeout() || err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      const timeoutErr = new Error(
        didTimeout()
          ? `[TIMEOUT] Request to ${pathOrUrl} timed out`
          : `[ABORTED] Request to ${pathOrUrl} was cancelled`
      );
      timeoutErr.status = didTimeout() ? 408 : 0;
      timeoutErr.code = didTimeout() ? 'TIMEOUT' : 'ABORTED';
      throw timeoutErr;
    }
    throw err;
  } finally {
    cleanup();
  }

  if (!res.ok) {
    let normalizedPath = normalizeApiPath(pathOrUrl);
    if (/^https?:\/\//i.test(String(pathOrUrl || ''))) {
      try {
        normalizedPath = new URL(pathOrUrl).pathname;
      } catch {
        // Fallback to normalizedPath
      }
    }
    if (shouldTriggerUnauthorized(res.status, normalizedPath)) {
      notifyUnauthorized(pathOrUrl, res.status, hadToken);
    }
    let detail = errorMessage;
    let parsedData = null;
    try {
      const raw = await res.text();
      parsedData = parseResponseBody(raw, res.headers.get('content-type') || '');
      detail = extractErrorMessage(parsedData, errorMessage);
    } catch {
      // Ignore secondary parse error
    }
    const err = new Error(`[${res.status}] ${detail}`);
    err.status = res.status;
    err.data = parsedData;
    throw err;
  }

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (Array.isArray(allowedTypes) && allowedTypes.length > 0) {
    const matches = allowedTypes.some((type) =>
      type.endsWith('/*') ? contentType.startsWith(type.slice(0, -1)) : contentType === type
    );
    if (!matches) {
      const err = new Error(
        `[UNEXPECTED_TYPE] Expected ${allowedTypes.join(' or ')}, received ${contentType || 'unknown'}`
      );
      err.status = res.status;
      throw err;
    }
  }

  return res.blob();
}

export async function fetchMediaBlob(pathOrUrl, opts = {}) {
  return fetchAuthenticatedBinary(pathOrUrl, {
    ...opts,
    allowedTypes: ['image/*', 'application/pdf'],
    errorMessage: 'Media request failed',
  });
}

export async function openAuthenticatedSse(
  path,
  {
    params = {},
    onEvent,
    onError,
    signal,
    credentials = 'same-origin',
  } = {}
) {
  const normalizedPath = normalizeApiPath(path);
  const url = resolveApiUrl(`${normalizedPath}${buildQuery(params)}`);
  const token = getToken();
  const hadToken = Boolean(token);

  let res;
  try {
    res = await fetch(url, {
      method: 'GET',
      signal,
      credentials,
      headers: {
        Accept: 'text/event-stream',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
    });
  } catch (err) {
    if (err?.name !== 'AbortError') {
      onError?.(err);
    }
    throw err;
  }

  if (!res.ok || !res.body) {
    if (shouldTriggerUnauthorized(res.status, normalizedPath)) {
      notifyUnauthorized(normalizedPath, res.status, hadToken);
    }
    const err = new Error(`[${res.status}] SSE stream failed`);
    err.status = res.status;
    onError?.(err);
    throw err;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let reportedError = false;

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true }).replace(/\r\n/g, '\n');
      const chunks = buffer.split('\n\n');
      buffer = chunks.pop() || '';

      for (const chunk of chunks) {
        if (!chunk.trim()) continue;
        let eventName = 'message';
        let eventId = null;
        const dataLines = [];

        for (const line of chunk.split('\n')) {
          if (!line || line.startsWith(':')) continue;
          if (line.startsWith('event:')) {
            eventName = line.slice(6).trim() || 'message';
          } else if (line.startsWith('id:')) {
            eventId = line.slice(3).trim();
          } else if (line.startsWith('data:')) {
            dataLines.push(line.slice(5).replace(/^ /, ''));
          }
        }

        if (dataLines.length > 0) {
          onEvent?.({
            event: eventName,
            id: eventId,
            data: dataLines.join('\n'),
          });
        }
      }
    }
  } catch (err) {
    if (err?.name !== 'AbortError') {
      reportedError = true;
      onError?.(err);
      throw err;
    }
  } finally {
    try {
      reader.releaseLock();
    } catch {
      // Ignore lock release errors
    }
    if (reportedError) {
      // Already notified
    }
  }
}

export const authApi = {
  login: (email, password) =>
    apiRequest('/api/auth/login', { method: 'POST', body: { email, password } }),
  register: (payload) =>
    apiRequest('/api/auth/register', { method: 'POST', body: payload }),
  registerVerify: (email, code) =>
    apiRequest('/api/auth/register/verify', { method: 'POST', body: { email, code } }),
  sendOtp: (email, purpose = 'REGISTRATION', phone = null) =>
    apiRequest('/api/auth/otp/send', {
      method: 'POST',
      body: { identifier: `REG:${email}`, email, phone, purpose },
    }),
  verifyOtp: (email, code) =>
    apiRequest('/api/auth/otp/verify', {
      method: 'POST',
      body: { identifier: `REG:${email}`, code },
    }),
  me: () => apiRequest('/api/auth/me', { cache: 'no-store' }),
};

export const profileApi = {
  get: () => apiRequest('/api/profile', { cache: 'no-store' }),
  update: (payload) => apiRequest('/api/profile', { method: 'PUT', body: payload }),
  patch: (payload) => apiRequest('/api/profile', { method: 'PATCH', body: payload }),
  uploadPhoto: (formData) =>
    apiRequest('/api/profile/photo', { method: 'POST', body: formData }),
  deletePhoto: () => apiRequest('/api/profile/photo', { method: 'DELETE' }),
};

export const mediaApi = {
  getBlob: (folder, filename, opts = {}) =>
    fetchMediaBlob(`/api/media/${encodeSegment(folder)}/${encodeSegment(filename)}`, opts),
  deleteAsset: (folder, filename) =>
    apiRequest(`/api/media/${encodeSegment(folder)}/${encodeSegment(filename)}`, {
      method: 'DELETE',
    }),
};

export const ownerApi = {
  getDashboard: (params = {}) =>
    apiRequest(`/api/owner/dashboard/realtime${buildQuery(params)}`, { cache: 'no-store' }),
  getReportSummary: (params = {}) =>
    apiRequest(`/api/owner/reports/summary${buildQuery(params)}`, { cache: 'no-store' }),
  streamRealtime: (opts = {}) =>
    openAuthenticatedSse('/api/owner/stream/realtime', opts),

  // Vehicles & FASTag
  listVehicles: (params = {}) =>
    apiRequest(`/api/owner/vehicles${buildQuery(params)}`, { cache: 'no-store' }),
  getVehicle: (vehicleId, params = {}) =>
    apiRequest(`/api/owner/vehicles/${encodeSegment(vehicleId)}${buildQuery(params)}`, {
      cache: 'no-store',
    }),
  createVehicle: (payload, params = {}) =>
    apiRequest(`/api/owner/vehicles${buildQuery(params)}`, { method: 'POST', body: payload }),
  updateVehicle: (vehicleId, payload, params = {}) =>
    apiRequest(`/api/owner/vehicles/${encodeSegment(vehicleId)}${buildQuery(params)}`, {
      method: 'PUT',
      body: payload,
    }),
  patchVehicle: (vehicleId, payload, params = {}) =>
    apiRequest(`/api/owner/vehicles/${encodeSegment(vehicleId)}${buildQuery(params)}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteVehicle: (vehicleId, params = {}) =>
    apiRequest(`/api/owner/vehicles/${encodeSegment(vehicleId)}${buildQuery(params)}`, {
      method: 'DELETE',
    }),
  uploadVehiclePhoto: (vehicleId, formData, params = {}) =>
    apiRequest(`/api/owner/vehicles/${encodeSegment(vehicleId)}/photo${buildQuery(params)}`, {
      method: 'POST',
      body: formData,
    }),
  uploadVehicleImage: (vehicleId, formData, params = {}) =>
    ownerApi.uploadVehiclePhoto(vehicleId, formData, params),
  rechargeFastag: (vehicleId, payload, params = {}) =>
    apiRequest(`/api/owner/vehicles/${encodeSegment(vehicleId)}/fastag-recharge${buildQuery(params)}`, {
      method: 'POST',
      body: payload,
    }),

  // Billing
  getBillingPlans: () =>
    apiRequest('/api/owner/billing/plans', { cache: 'no-store' }),
  getCoupons: (params = {}) =>
    apiRequest(`/api/owner/billing/coupons${buildQuery(params)}`, { cache: 'no-store' }),
  getSubscription: (params = {}) =>
    apiRequest(`/api/owner/billing/subscription${buildQuery(params)}`, { cache: 'no-store' }),
  getSubscriptions: (params = {}) =>
    apiRequest(`/api/owner/billing/subscriptions${buildQuery(params)}`, { cache: 'no-store' }),
  getSubscriptionHistory: (params = {}) =>
    apiRequest(`/api/owner/billing/subscriptions/history${buildQuery(params)}`, {
      cache: 'no-store',
    }),
  applyCoupon: (payload, params = {}) =>
    apiRequest(`/api/owner/billing/apply-coupon${buildQuery(params)}`, {
      method: 'POST',
      body: payload,
    }),
  createCheckoutOrder: (payload, params = {}) =>
    apiRequest(`/api/owner/billing/checkout${buildQuery(params)}`, {
      method: 'POST',
      body: payload,
    }),
  verifyPayment: (payload, params = {}) =>
    apiRequest(`/api/owner/billing/verify${buildQuery(params)}`, {
      method: 'POST',
      body: payload,
    }),
  cancelQueuedPlan: (subscriptionId, payload = {}, params = {}) =>
    apiRequest(
      `/api/owner/billing/subscriptions/${encodeSegment(subscriptionId)}/cancel${buildQuery(params)}`,
      {
        method: 'POST',
        body: payload,
      }
    ),
  cancelSubscription: (subscriptionId, payload = {}, params = {}) =>
    ownerApi.cancelQueuedPlan(subscriptionId, payload, params),
  getRefundStatus: (subscriptionId, params = {}) =>
    apiRequest(
      `/api/owner/billing/subscriptions/${encodeSegment(subscriptionId)}/refund${buildQuery(params)}`,
      { cache: 'no-store' }
    ),

  // Trips, Location & Expenses
  listTrips: (params = {}) =>
    apiRequest(`/api/owner/trips${buildQuery(params)}`, { cache: 'no-store' }),
  getTripDetail: (tripId, params = {}) =>
    apiRequest(`/api/owner/trips/${encodeSegment(tripId)}${buildQuery(params)}`, {
      cache: 'no-store',
    }),
  getTripLocation: (tripId, params = {}) =>
    apiRequest(`/api/owner/trips/${encodeSegment(tripId)}/location${buildQuery(params)}`, {
      cache: 'no-store',
    }),
  getTripExpenses: (tripId, params = {}) =>
    apiRequest(`/api/owner/trips/${encodeSegment(tripId)}/expenses${buildQuery(params)}`, {
      cache: 'no-store',
    }),
  getTripSummaryPdfBlob: (tripId, params = {}, opts = {}) =>
    fetchAuthenticatedBinary(
      `/api/owner/trips/${encodeSegment(tripId)}/summary.pdf${buildQuery(params)}`,
      {
        ...opts,
        allowedTypes: ['application/pdf'],
        errorMessage: 'Failed to download trip summary PDF',
      }
    ),
  createTrip: (payload, params = {}) =>
    apiRequest(`/api/owner/trips${buildQuery(params)}`, { method: 'POST', body: payload }),
  updateTrip: (tripId, payload, params = {}) =>
    apiRequest(`/api/owner/trips/${encodeSegment(tripId)}${buildQuery(params)}`, {
      method: 'PUT',
      body: payload,
    }),
  patchTrip: (tripId, payload, params = {}) =>
    apiRequest(`/api/owner/trips/${encodeSegment(tripId)}${buildQuery(params)}`, {
      method: 'PATCH',
      body: payload,
    }),
  deleteTrip: (tripId, params = {}) =>
    apiRequest(`/api/owner/trips/${encodeSegment(tripId)}${buildQuery(params)}`, {
      method: 'DELETE',
    }),

  // Anti-Theft Settings
  getAntiTheftSettings: (params = {}) =>
    apiRequest(`/api/owner/settings/anti-theft${buildQuery(params)}`, { cache: 'no-store' }),
  updateAntiTheftSettings: (payload, params = {}) =>
    apiRequest(`/api/owner/settings/anti-theft${buildQuery(params)}`, {
      method: 'PUT',
      body: payload,
    }),

  // Drivers
  listDrivers: (params = {}) =>
    apiRequest(`/api/owner/drivers${buildQuery(params)}`, { cache: 'no-store' }),
  deleteDriver: (driverId, params = {}) =>
    apiRequest(`/api/owner/drivers/${encodeSegment(driverId)}${buildQuery(params)}`, {
      method: 'DELETE',
    }),

  // Expenses Review
  listExpenses: (params = {}) =>
    apiRequest(`/api/owner/expenses/pending-review${buildQuery(params)}`, { cache: 'no-store' }),
  reviewExpense: (expenseId, payload, params = {}) =>
    apiRequest(`/api/owner/expenses/${encodeSegment(expenseId)}/review${buildQuery(params)}`, {
      method: 'POST',
      body: payload,
    }),
  approveExpense: (expenseId, payload = { decision: 'APPROVE' }, params = {}) =>
    ownerApi.reviewExpense(
      expenseId,
      {
        decision: payload?.decision || payload?.status || 'APPROVE',
        adjustedAmount: payload?.adjustedAmount ?? null,
        reason: payload?.reason ?? null,
      },
      params
    ),
  rejectExpense: (expenseId, payload = { reason: 'Rejected by owner' }, params = {}) =>
    ownerApi.reviewExpense(
      expenseId,
      {
        decision: 'REJECT',
        reason: payload?.reason ?? 'Rejected by owner',
      },
      params
    ),

  // WebSocket
  openTrackingSocket: (path = '/ws/tracking') => new WebSocket(buildWsUrl(path)),
};

export const driverApi = {
  getProfile: () => apiRequest('/api/driver/profile', { cache: 'no-store' }),
  uploadPhoto: (formData) =>
    apiRequest('/api/driver/profile/photo', { method: 'POST', body: formData }),
  getActiveTrip: () => apiRequest('/api/driver/trips/active', { cache: 'no-store' }),
  getTripExpenses: (tripId) =>
    apiRequest(`/api/driver/trips/${encodeSegment(tripId)}/expenses`, { cache: 'no-store' }),
  completeTrip: (tripId, payload = {}) =>
    apiRequest(`/api/driver/trips/${encodeSegment(tripId)}/complete`, {
      method: 'PUT',
      body: payload,
    }),
  parseVoiceExpense: (transcript, params = {}) =>
    apiRequest(
      `/api/driver/expenses/voice${buildQuery({ transcript, ...params })}`,
      { method: 'POST' }
    ),
  scanReceipt: (formData, params = {}) =>
    apiRequest(`/api/driver/expenses/scan${buildQuery(params)}`, {
      method: 'POST',
      body: formData,
    }),
  confirmExpense: (payload) =>
    apiRequest('/api/driver/expenses/confirm', { method: 'POST', body: payload }),
  addManualExpense: (payload) =>
    apiRequest('/api/driver/expenses/manual', { method: 'POST', body: payload }),
};

export const superAdminApi = {
  getDashboard: () =>
    apiRequest('/api/super-admin/dashboard/realtime', { cache: 'no-store' }),
  streamRealtime: (opts = {}) =>
    openAuthenticatedSse('/api/super-admin/stream/realtime', opts),

  getSalesHistory: (range = 'month') =>
    apiRequest(`/api/super-admin/sales-history${buildQuery({ range: String(range || 'month') })}`, {
      cache: 'no-store',
    }),

  getUser: (userId) =>
    apiRequest(`/api/super-admin/users/${encodeSegment(userId)}`, { cache: 'no-store' }),
  updateUser: (userId, payload) =>
    apiRequest(`/api/super-admin/users/${encodeSegment(userId)}`, {
      method: 'PUT',
      body: payload,
    }),
  uploadUserPhoto: (userId, formData) =>
    apiRequest(`/api/super-admin/users/${encodeSegment(userId)}/photo`, {
      method: 'POST',
      body: formData,
    }),

  listOwners: (params = {}) =>
    apiRequest(`/api/super-admin/owners${buildQuery(params)}`, { cache: 'no-store' }),
  getOwnerBillingOverview: (ownerId) =>
    apiRequest(`/api/super-admin/owners/${encodeSegment(ownerId)}/billing-overview`, {
      cache: 'no-store',
    }),
  deleteOwner: (ownerId, { cascade = false } = {}) =>
    apiRequest(`/api/super-admin/owners/${encodeSegment(ownerId)}${buildQuery({ cascade })}`, {
      method: 'DELETE',
    }),
  listDrivers: (params = {}) =>
    apiRequest(`/api/super-admin/drivers${buildQuery(params)}`, { cache: 'no-store' }),
  deleteDriver: (driverId) =>
    apiRequest(`/api/super-admin/drivers/${encodeSegment(driverId)}`, {
      method: 'DELETE',
    }),
  deleteVehicle: (vehicleId) =>
    apiRequest(`/api/super-admin/vehicles/${encodeSegment(vehicleId)}`, {
      method: 'DELETE',
    }),

  listPlans: () => apiRequest('/api/super-admin/plans', { cache: 'no-store' }),
  createPlan: (payload) =>
    apiRequest('/api/super-admin/plans', { method: 'POST', body: payload }),
  updatePlan: (planId, payload) =>
    apiRequest(`/api/super-admin/plans/${encodeSegment(planId)}`, {
      method: 'PUT',
      body: payload,
    }),
  deletePlan: (planId) =>
    apiRequest(`/api/super-admin/plans/${encodeSegment(planId)}`, {
      method: 'DELETE',
    }),

  listCoupons: () => apiRequest('/api/super-admin/coupons', { cache: 'no-store' }),
  createCoupon: (payload) =>
    apiRequest('/api/super-admin/coupons', { method: 'POST', body: payload }),
  updateCoupon: (couponId, payload) =>
    apiRequest(`/api/super-admin/coupons/${encodeSegment(couponId)}`, {
      method: 'PUT',
      body: payload,
    }),
  toggleCoupon: (couponId) =>
    apiRequest(`/api/super-admin/coupons/${encodeSegment(couponId)}/toggle`, {
      method: 'PUT',
    }),
  deleteCoupon: (couponId) =>
    apiRequest(`/api/super-admin/coupons/${encodeSegment(couponId)}`, {
      method: 'DELETE',
    }),

  getOwnerSubscription: (ownerId) =>
    apiRequest(`/api/super-admin/subscriptions/${encodeSegment(ownerId)}`, {
      cache: 'no-store',
    }),
  getOwnerSubscriptionHistory: (ownerId) =>
    apiRequest(`/api/super-admin/subscriptions/${encodeSegment(ownerId)}/history`, {
      cache: 'no-store',
    }),
  getOwnerRefunds: (ownerId) =>
    apiRequest(`/api/super-admin/subscriptions/${encodeSegment(ownerId)}/refunds`, {
      cache: 'no-store',
    }),
  grantSubscription: (payload) =>
    apiRequest('/api/super-admin/subscriptions/grant', { method: 'POST', body: payload }),
  updateSubscription: (ownerId, payload) =>
    apiRequest(`/api/super-admin/subscriptions/${encodeSegment(ownerId)}`, {
      method: 'PUT',
      body: payload,
    }),
  extendSubscription: (ownerId, payload) =>
    apiRequest(`/api/super-admin/subscriptions/${encodeSegment(ownerId)}/extend`, {
      method: 'PUT',
      body: payload,
    }),
  cancelSubscription: (ownerId, payload) =>
    apiRequest(`/api/super-admin/subscriptions/${encodeSegment(ownerId)}/cancel`, {
      method: 'PUT',
      body: payload,
    }),
};

const apiClient = {
  get: (path, opts) => apiRequest(path, { ...opts, method: 'GET' }),
  post: (path, body, opts) => apiRequest(path, { ...opts, method: 'POST', body }),
  put: (path, body, opts) => apiRequest(path, { ...opts, method: 'PUT', body }),
  patch: (path, body, opts) => apiRequest(path, { ...opts, method: 'PATCH', body }),
  delete: (path, opts) => apiRequest(path, { ...opts, method: 'DELETE' }),
  request: apiRequest,
  auth: authApi,
  profile: profileApi,
  media: mediaApi,
  owner: ownerApi,
  driver: driverApi,
  superAdmin: superAdminApi,
};

export { apiClient };
export default apiClient;