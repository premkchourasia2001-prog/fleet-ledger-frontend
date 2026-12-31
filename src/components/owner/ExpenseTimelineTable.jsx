import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  Filter,
  Flag,
  Gauge,
  MapPin,
  Maximize2,
  RefreshCw,
  X,
  XCircle,
} from 'lucide-react';
import { fetchMediaBlob, ownerApi, resolveApiUrl } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const formatInr = (val) => {
  const num = Number(val);
  if (!Number.isFinite(num)) return '—';
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num)}`;
};

function formatTimestamp(ev) {
  if (ev?.timestampLabel) return ev.timestampLabel;
  const raw = ev?.timestamp || ev?.createdAt || ev?.recordedAt || ev?.loggedAt;
  if (!raw) return '—';
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) return String(raw);
  return d.toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getSortTime(ev) {
  const raw = ev?.timestamp || ev?.createdAt || ev?.recordedAt || ev?.loggedAt;
  if (!raw) return 0;
  const t = new Date(raw).getTime();
  return Number.isFinite(t) ? t : 0;
}

function useSafeTheme() {
  const [localNight] = useState(() => {
    try {
      return localStorage.getItem('fleet_ledger_theme') !== 'day';
    } catch {
      return true;
    }
  });

  try {
    const ctx = useTheme();
    if (ctx) return ctx;
  } catch {
    // Fallback when rendered outside ThemeProvider
  }

  return { isNight: localNight };
}

function resolveExpenseEntryKind(ev) {
  const rawSource = String(
    ev?.source ||
      ev?.entrySource ||
      ev?.expenseSource ||
      ev?.inputMode ||
      ev?.inputMethod ||
      ev?.creationMode ||
      ev?.originType ||
      ''
  ).toUpperCase();

  const receiptUrl =
    ev?.receiptImageUrl ||
    ev?.receiptUrl ||
    ev?.documentUrl ||
    ev?.attachmentUrl ||
    ev?.imageUrl ||
    '';

  const hasOcrSignals = Boolean(
    ev?.scanId ||
      ev?.receiptScanId ||
      ev?.ocrText ||
      ev?.ocrRawText ||
      (ev?.ocrAmountSnapshot !== null && ev?.ocrAmountSnapshot !== undefined) ||
      (ev?.ocrConfidence !== null && ev?.ocrConfidence !== undefined) ||
      receiptUrl
  );

  if (rawSource.includes('MANUAL')) return 'MANUAL';
  if (rawSource.includes('OCR') || rawSource.includes('SCAN') || rawSource.includes('RECEIPT')) {
    return 'OCR';
  }
  return hasOcrSignals ? 'OCR' : 'MANUAL';
}

function formatConfidence(val) {
  if (val === null || val === undefined || val === '') return '—';
  const num = Number(val);
  if (!Number.isFinite(num)) return String(val);
  return num <= 1 ? `${(num * 100).toFixed(1)}%` : `${num.toFixed(1)}%`;
}

function formatFieldLabel(key) {
  return String(key)
    .replace(/([A-Z])/g, ' $1')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase())
    .trim();
}

function normalizeEvent(ev, idx, source = 'event') {
  const rawType = String(
    ev?.type ||
      ev?.category ||
      ev?.expenseType ||
      (source === 'expense' ? 'EXPENSE' : 'LOG')
  ).toUpperCase();
  const status = String(ev?.verificationStatus || ev?.status || '').toUpperCase();
  const flagged = Boolean(
    ev?.flagged ||
      ev?.flaggedForReview ||
      ev?.anomaly ||
      status === 'FLAGGED' ||
      status === 'PENDING_OWNER_APPROVAL'
  );
  const approved = status === 'APPROVED' || status === 'CONFIRMED';
  const rejected = status === 'REJECTED';

  const rawAmount = ev?.amountInr ?? ev?.amount ?? ev?.ocrAmountSnapshot ?? null;
  const amount =
    rawAmount !== null &&
    rawAmount !== undefined &&
    rawAmount !== '' &&
    Number.isFinite(Number(rawAmount))
      ? Number(rawAmount)
      : null;

  const rawOdo = ev?.odometerKm ?? ev?.odometer ?? ev?.odometerReading ?? null;
  const odometerKm =
    rawOdo !== null &&
    rawOdo !== undefined &&
    rawOdo !== '' &&
    Number.isFinite(Number(rawOdo))
      ? Number(rawOdo)
      : null;

  const rawId = ev?.id ?? ev?.expenseId ?? `${source}-${idx}`;
  const receiptUrl =
    ev?.receiptImageUrl ||
    ev?.receiptUrl ||
    ev?.documentUrl ||
    ev?.attachmentUrl ||
    ev?.imageUrl ||
    '';

  return {
    id: `${source}-${rawId}`,
    rawId,
    source,
    entryKind: resolveExpenseEntryKind(ev),
    timestampLabel: formatTimestamp(ev),
    sortTime: getSortTime(ev),
    type: rawType,
    status: status || 'PENDING',
    details:
      ev?.details ||
      ev?.description ||
      ev?.notes ||
      ev?.merchant ||
      ev?.vendorName ||
      ev?.location ||
      '—',
    merchant: ev?.merchant || ev?.vendorName || ev?.merchantName || '',
    notes: ev?.notes || ev?.description || '',
    scanId: ev?.scanId || ev?.receiptScanId || '',
    ocrConfidence: ev?.ocrConfidence ?? ev?.confidence ?? null,
    ocrText: ev?.ocrText || ev?.ocrRawText || '',
    location: ev?.location || ev?.city || '',
    amount,
    ocrAmountSnapshot: ev?.ocrAmountSnapshot ?? null,
    odometerKm,
    receiptUrl,
    flagged,
    approved,
    rejected,
    flagReason: ev?.flagReason || ev?.reviewReason || '',
    raw: ev,
  };
}

function extractList(payload) {
  if (Array.isArray(payload)) return payload;
  if (Array.isArray(payload?.events)) return payload.events;
  if (Array.isArray(payload?.timeline)) return payload.timeline;
  if (Array.isArray(payload?.expenses)) return payload.expenses;
  if (Array.isArray(payload?.content)) return payload.content;
  if (Array.isArray(payload?.data)) return payload.data;
  return [];
}

function ReceiptDetailsModal({ item, isNight, onClose }) {
  const [imageSrc, setImageSrc] = useState('');
  const [loadingImg, setLoadingImg] = useState(false);
  const [imgError, setImgError] = useState('');
  const [zoomed, setZoomed] = useState(false);
  const [copiedKey, setCopiedKey] = useState('');

  useEffect(() => {
    if (!item) return undefined;
    let active = true;
    let objectUrl = '';

    const rawUrl = item.receiptUrl;
    setImageSrc('');
    setImgError('');
    setZoomed(false);

    if (item.entryKind !== 'OCR') return undefined;

    if (!rawUrl) {
      setImgError('No receipt image URL was attached to this OCR scan.');
      return undefined;
    }

    if (rawUrl.startsWith('data:') || rawUrl.startsWith('blob:')) {
      setImageSrc(rawUrl);
      return undefined;
    }

    setLoadingImg(true);
    const controller = new AbortController();

    fetchMediaBlob(rawUrl, { signal: controller.signal, timeoutMs: 25000 })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setImageSrc(objectUrl);
      })
      .catch(() => {
        if (!active) return;
        setImageSrc(resolveApiUrl(rawUrl));
      })
      .finally(() => {
        if (active) setLoadingImg(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [item]);

  useEffect(() => {
    if (!item) return undefined;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (zoomed) setZoomed(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, zoomed, onClose]);

  const extraFields = useMemo(() => {
    if (!item?.raw || typeof item.raw !== 'object') return [];
    const hiddenKeys = new Set([
      'id',
      'expenseId',
      'tripId',
      'ownerId',
      'type',
      'category',
      'expenseType',
      'status',
      'verificationStatus',
      'amount',
      'amountInr',
      'ocrAmountSnapshot',
      'ocrConfidence',
      'confidence',
      'ocrText',
      'ocrRawText',
      'scanId',
      'receiptScanId',
      'odometer',
      'odometerKm',
      'odometerReading',
      'merchant',
      'vendorName',
      'merchantName',
      'notes',
      'description',
      'details',
      'location',
      'city',
      'flagged',
      'flaggedForReview',
      'anomaly',
      'flagReason',
      'reviewReason',
      'receiptImageUrl',
      'receiptUrl',
      'documentUrl',
      'attachmentUrl',
      'imageUrl',
      'createdAt',
      'updatedAt',
      'timestamp',
      'recordedAt',
      'loggedAt',
      'timestampLabel',
    ]);

    return Object.entries(item.raw)
      .filter(([key, val]) => {
        if (hiddenKeys.has(key)) return false;
        if (val === null || val === undefined || val === '') return false;
        return typeof val !== 'object';
      })
      .slice(0, 12);
  }, [item]);

  if (!item || typeof document === 'undefined') return null;

  const isOcr = item.entryKind === 'OCR';
  const detailBoxClass = isNight
    ? 'rounded-2xl border border-white/10 bg-slate-950/60 p-3'
    : 'rounded-2xl border border-slate-200 bg-slate-50 p-3';

  const copyText = async (key, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(String(value));
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(''), 1400);
    } catch {
      // Ignore clipboard permission errors
    }
  };

  return createPortal(
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-[10000] flex items-end sm:items-center justify-center bg-slate-950/80 backdrop-blur-sm p-0 sm:p-5 overflow-y-auto"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          className={`w-full ${
            isOcr ? 'max-w-5xl' : 'max-w-3xl'
          } max-h-[94vh] sm:max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl border shadow-2xl my-auto ${
            isNight
              ? 'bg-[#111c33] border-white/15 text-slate-100'
              : 'bg-white border-slate-200 text-slate-900'
          }`}
        >
          {/* Sticky Header */}
          <div
            className={`sticky top-0 z-10 flex items-start justify-between gap-3 border-b px-4 py-3.5 sm:px-6 sm:py-4 backdrop-blur-xl ${
              isNight
                ? 'bg-[#111c33]/95 border-white/10'
                : 'bg-white/95 border-slate-200'
            }`}
          >
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                <span
                  className={`rounded-lg px-2.5 py-0.5 text-[10px] font-extrabold border ${
                    isOcr
                      ? 'bg-cyan-500/15 text-cyan-400 border-cyan-400/30'
                      : isNight
                      ? 'bg-white/10 text-slate-300 border-white/15'
                      : 'bg-slate-100 text-slate-700 border-slate-200'
                  }`}
                >
                  {isOcr ? 'OCR RECEIPT' : 'MANUAL ENTRY'}
                </span>
                <span
                  className={`rounded-lg px-2.5 py-0.5 text-[10px] font-bold border ${
                    item.approved
                      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
                      : item.rejected
                      ? 'bg-rose-500/15 text-rose-400 border-rose-500/30'
                      : 'bg-blue-500/15 text-blue-400 border-blue-500/30'
                  }`}
                >
                  {item.status}
                </span>
                <span className="text-[11px] sm:text-xs font-mono opacity-75">
                  {item.timestampLabel}
                </span>
              </div>
              <h4 className="text-sm sm:text-lg font-extrabold mt-1.5 break-words">
                {item.type} · {item.details}
              </h4>
            </div>
            <button
              type="button"
              onClick={onClose}
              className={`rounded-xl p-2 transition shrink-0 ${
                isNight ? 'hover:bg-white/10 text-slate-300' : 'hover:bg-slate-100 text-slate-600'
              }`}
              aria-label="Close receipt popup"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="p-4 sm:p-6 space-y-5">
            {/* Body: Two-column for OCR, single wide column for MANUAL */}
            <div className={isOcr ? 'grid grid-cols-1 lg:grid-cols-12 gap-5 items-start' : 'space-y-4'}>
              {isOcr && (
                <div className="lg:col-span-6 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold uppercase tracking-wider opacity-70">
                      Receipt Image
                    </span>
                    {imageSrc && (
                      <button
                        type="button"
                        onClick={() => setZoomed(true)}
                        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                          isNight
                            ? 'bg-white/5 border-white/15 hover:bg-white/10 text-cyan-200'
                            : 'bg-slate-50 border-slate-200 hover:bg-slate-100 text-blue-700'
                        }`}
                      >
                        <Maximize2 className="h-3 w-3" /> Expand
                      </button>
                    )}
                  </div>
                  <div
                    className={`min-h-[240px] sm:min-h-[320px] lg:min-h-[420px] max-h-[55vh] w-full rounded-2xl border p-3 flex items-center justify-center overflow-hidden ${
                      isNight ? 'bg-slate-950/80 border-white/10' : 'bg-slate-50 border-slate-200'
                    }`}
                  >
                    {loadingImg ? (
                      <div className="inline-flex items-center gap-2 text-xs font-semibold opacity-75">
                        <RefreshCw className="h-4 w-4 animate-spin" /> Loading receipt image...
                      </div>
                    ) : imageSrc ? (
                      <img
                        src={imageSrc}
                        alt={`Receipt for ${item.details}`}
                        onClick={() => setZoomed(true)}
                        onError={() => setImgError('Unable to render receipt image.')}
                        className="max-h-[48vh] max-w-full object-contain rounded-xl cursor-zoom-in"
                      />
                    ) : (
                      <div className="text-center space-y-1 text-xs opacity-75">
                        <FileText className="h-6 w-6 mx-auto opacity-60" />
                        <p>{imgError || 'No receipt image available.'}</p>
                      </div>
                    )}
                  </div>
                </div>
              )}

              <div className={isOcr ? 'lg:col-span-6 space-y-3.5' : 'space-y-3.5'}>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                  <div className={detailBoxClass}>
                    <p className="text-[10px] uppercase tracking-wider opacity-65">Amount</p>
                    <p className="font-mono text-sm font-extrabold mt-0.5">
                      {item.amount !== null ? formatInr(item.amount) : '—'}
                    </p>
                  </div>
                  <div className={detailBoxClass}>
                    <p className="text-[10px] uppercase tracking-wider opacity-65">OCR Snapshot</p>
                    <p className="font-mono text-sm font-extrabold mt-0.5">
                      {item.ocrAmountSnapshot !== null && item.ocrAmountSnapshot !== undefined
                        ? formatInr(item.ocrAmountSnapshot)
                        : '—'}
                    </p>
                  </div>
                  <div className={detailBoxClass}>
                    <p className="text-[10px] uppercase tracking-wider opacity-65">Odometer</p>
                    <p className="font-mono font-bold mt-0.5">
                      {item.odometerKm !== null
                        ? `${item.odometerKm.toLocaleString('en-IN')} km`
                        : '—'}
                    </p>
                  </div>
                  <div className={detailBoxClass}>
                    <p className="text-[10px] uppercase tracking-wider opacity-65">Merchant / Vendor</p>
                    <p className="font-semibold mt-0.5 break-words">{item.merchant || '—'}</p>
                  </div>
                  <div className={detailBoxClass}>
                    <p className="text-[10px] uppercase tracking-wider opacity-65">Location</p>
                    <p className="font-semibold mt-0.5 break-words">{item.location || '—'}</p>
                  </div>
                  <div className={detailBoxClass}>
                    <div className="flex items-center justify-between gap-1">
                      <p className="text-[10px] uppercase tracking-wider opacity-65">
                        {isOcr ? 'Scan ID / Confidence' : 'Entry ID'}
                      </p>
                      {(item.scanId || item.rawId) && (
                        <button
                          type="button"
                          onClick={() => copyText('scanId', item.scanId || item.rawId)}
                          className="opacity-65 hover:opacity-100"
                          title="Copy ID"
                        >
                          {copiedKey === 'scanId' ? (
                            <Check className="h-3 w-3 text-emerald-400" />
                          ) : (
                            <Copy className="h-3 w-3" />
                          )}
                        </button>
                      )}
                    </div>
                    <p className="font-mono font-semibold mt-0.5 break-all">
                      {isOcr
                        ? `${item.scanId || item.rawId} · ${formatConfidence(item.ocrConfidence)}`
                        : String(item.rawId)}
                    </p>
                  </div>
                </div>

                {(item.notes || item.flagReason || item.ocrText) && (
                  <div className={`${detailBoxClass} space-y-2.5 text-xs`}>
                    {item.notes && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wider opacity-65">Notes</p>
                        <p className="mt-0.5 whitespace-pre-wrap break-words">{item.notes}</p>
                      </div>
                    )}
                    {item.flagReason && (
                      <div className="text-rose-400">
                        <p className="text-[10px] uppercase tracking-wider opacity-80">Flag Reason</p>
                        <p className="mt-0.5 font-semibold break-words">{item.flagReason}</p>
                      </div>
                    )}
                    {item.ocrText && (
                      <div>
                        <p className="text-[10px] uppercase tracking-wider opacity-65">
                          Extracted OCR Text
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] whitespace-pre-wrap break-words opacity-90 max-h-36 overflow-y-auto">
                          {item.ocrText}
                        </p>
                      </div>
                    )}
                  </div>
                )}

                {extraFields.length > 0 && (
                  <div className={`${detailBoxClass} text-xs`}>
                    <p className="text-[10px] uppercase tracking-wider opacity-65 mb-2">
                      Additional Receipt Fields
                    </p>
                    <div className="space-y-2">
                      {extraFields.map(([key, val]) => {
                        const strVal = String(val);
                        const isLong = strVal.length > 24;
                        return (
                          <div
                            key={key}
                            className="flex flex-col sm:flex-row sm:items-start justify-between gap-1.5 sm:gap-3 border-b last:border-b-0 border-current/10 pb-2 last:pb-0"
                          >
                            <span className="opacity-65 shrink-0">{formatFieldLabel(key)}</span>
                            <div className="flex items-center justify-between sm:justify-end gap-1.5 min-w-0">
                              <span
                                className={`font-mono font-semibold ${
                                  isLong ? 'break-all text-[11px]' : 'truncate'
                                }`}
                              >
                                {strVal}
                              </span>
                              {isLong && (
                                <button
                                  type="button"
                                  onClick={() => copyText(key, strVal)}
                                  className="opacity-65 hover:opacity-100 shrink-0"
                                  title={`Copy ${key}`}
                                >
                                  {copiedKey === key ? (
                                    <Check className="h-3 w-3 text-emerald-400" />
                                  ) : (
                                    <Copy className="h-3 w-3" />
                                  )}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>

          <div
            className={`sticky bottom-0 flex items-center justify-end border-t px-4 py-3 sm:px-6 backdrop-blur-xl ${
              isNight
                ? 'bg-[#111c33]/95 border-white/10'
                : 'bg-white/95 border-slate-200'
            }`}
          >
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto rounded-xl bg-blue-600 hover:bg-blue-500 text-white px-5 py-2 text-xs font-bold transition"
            >
              Done
            </button>
          </div>
        </div>
      </div>

      {zoomed && imageSrc && (
        <div
          onClick={() => setZoomed(false)}
          className="fixed inset-0 z-[10001] flex items-center justify-center bg-black/90 p-4"
        >
          <button
            type="button"
            onClick={() => setZoomed(false)}
            className="absolute top-4 right-4 rounded-xl bg-white/15 hover:bg-white/25 text-white p-2"
            aria-label="Close zoomed receipt"
          >
            <X className="h-5 w-5" />
          </button>
          <img
            src={imageSrc}
            alt={`Zoomed receipt for ${item.details}`}
            onClick={(e) => e.stopPropagation()}
            className="max-h-[92vh] max-w-[94vw] object-contain rounded-xl shadow-2xl"
          />
        </div>
      )}
    </>,
    document.body
  );
}

export default function ExpenseTimelineTable({
  events: propEvents = null,
  expenses: propExpenses = null,
  timeline: propTimeline = null,
  tripId = null,
  busyId: externalBusyId = null,
  onViewReceipt,
  onFlagEvent,
  onApproveEvent,
  onApproveExpense,
  onRejectExpense,
  onMutated,
}) {
  const { showToast } = useAuth();
  const { isNight } = useSafeTheme();

  const [backendExpenses, setBackendExpenses] = useState([]);
  const [backendTimeline, setBackendTimeline] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [internalBusyId, setInternalBusyId] = useState(null);
  const [popupReceipt, setPopupReceipt] = useState(null);

  const [typeFilter, setTypeFilter] = useState('ALL');
  const [onlyFlagged, setOnlyFlagged] = useState(false);
  const seqRef = useRef(0);

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const fetchFromBackend = useCallback(async () => {
    const seq = ++seqRef.current;
    setLoading(true);
    setError(null);

    try {
      if (tripId) {
        const [expRes, tlRes] = await Promise.all([
          ownerApi.getTripExpenses?.(tripId).catch(() => []),
          ownerApi.getTripTimeline?.(tripId).catch(() => []),
        ]);
        if (seq !== seqRef.current) return;
        setBackendExpenses(extractList(expRes));
        setBackendTimeline(extractList(tlRes));
      } else {
        const expRes = await ownerApi.listExpenses().catch(() => []);
        if (seq !== seqRef.current) return;
        setBackendExpenses(extractList(expRes));
        setBackendTimeline([]);
      }
    } catch (err) {
      if (seq !== seqRef.current) return;
      setError(err?.message || 'Failed to load expenses/timeline from backend');
    } finally {
      if (seq === seqRef.current) setLoading(false);
    }
  }, [tripId]);

  useEffect(() => {
    fetchFromBackend();
  }, [fetchFromBackend]);

  const normalized = useMemo(() => {
    const combined = [];
    const seenEntityIds = new Set();

    const pushList = (list, source) => {
      if (!Array.isArray(list)) return;
      list.forEach((ev, idx) => {
        const entityId = ev?.expenseId ?? ev?.id ?? null;
        const dedupeKey =
          entityId != null && source !== 'event'
            ? `entity:${entityId}`
            : `${source}:${entityId ?? idx}`;
        if (seenEntityIds.has(dedupeKey)) return;
        seenEntityIds.add(dedupeKey);
        combined.push(normalizeEvent(ev, idx, source));
      });
    };

    pushList(backendExpenses, 'expense');
    pushList(propExpenses, 'expense');
    pushList(backendTimeline, 'timeline');
    pushList(propTimeline, 'timeline');
    pushList(propEvents, 'event');

    return combined.sort((a, b) => b.sortTime - a.sortTime);
  }, [backendExpenses, backendTimeline, propExpenses, propTimeline, propEvents]);

  const types = useMemo(() => {
    const set = new Set(['ALL']);
    for (const item of normalized) {
      if (item.type) set.add(item.type);
    }
    return Array.from(set);
  }, [normalized]);

  const filtered = useMemo(() => {
    return normalized.filter((item) => {
      if (typeFilter !== 'ALL' && item.type !== typeFilter) return false;
      if (onlyFlagged && !item.flagged) return false;
      return true;
    });
  }, [normalized, typeFilter, onlyFlagged]);

  const handleReceiptClick = (ev) => {
    setPopupReceipt(ev);
    if (ev.entryKind === 'OCR') {
      onViewReceipt?.(ev.raw || ev);
    }
  };

  const handleApprove = async (item) => {
    const targetId = item.raw?.expenseId ?? item.raw?.id ?? item.rawId;

    if (onApproveExpense) {
      await onApproveExpense(targetId, {
        decision: 'APPROVE',
        status: 'APPROVED',
        tripId: item.raw?.tripId ?? tripId,
      });
      await fetchFromBackend();
      return;
    }
    if (onApproveEvent) {
      await onApproveEvent(item.raw || item);
      await fetchFromBackend();
      return;
    }

    setInternalBusyId(item.id);
    try {
      await ownerApi.approveExpense(targetId, {
        decision: 'APPROVE',
        status: 'APPROVED',
        tripId: item.raw?.tripId ?? tripId,
      });
      notify('Expense approved', 'success');
      await fetchFromBackend();
      onMutated?.();
    } catch (err) {
      notify(err?.message || 'Failed to approve expense', 'error');
    } finally {
      setInternalBusyId(null);
    }
  };

  const handleReject = async (item) => {
    const targetId = item.raw?.expenseId ?? item.raw?.id ?? item.rawId;

    if (onRejectExpense) {
      await onRejectExpense(targetId, {
        decision: 'REJECT',
        reason: 'Rejected by owner',
        tripId: item.raw?.tripId ?? tripId,
      });
      await fetchFromBackend();
      return;
    }

    setInternalBusyId(item.id);
    try {
      await ownerApi.rejectExpense(targetId, {
        decision: 'REJECT',
        reason: 'Rejected by owner',
        tripId: item.raw?.tripId ?? tripId,
      });
      notify('Expense rejected', 'info');
      await fetchFromBackend();
      onMutated?.();
    } catch (err) {
      notify(err?.message || 'Failed to reject expense', 'error');
    } finally {
      setInternalBusyId(null);
    }
  };

  const handleFlag = async (item) => {
    const targetId = item.raw?.id ?? item.rawId;
    const payload = {
      flagged: !item.flagged,
      reason: item.flagged ? 'Cleared by owner' : 'Flagged for anomaly review',
    };

    if (onFlagEvent) {
      await onFlagEvent(targetId, payload);
      await fetchFromBackend();
      return;
    }

    const effectiveTripId = item.raw?.tripId ?? tripId;
    if (!effectiveTripId) {
      notify('Missing trip ID to flag timeline event', 'error');
      return;
    }
    setInternalBusyId(item.id);
    try {
      await ownerApi.flagTripEvent(effectiveTripId, targetId, payload);
      notify(item.flagged ? 'Flag cleared' : 'Event flagged [!]', 'info');
      await fetchFromBackend();
      onMutated?.();
    } catch (err) {
      notify(err?.message || 'Failed to update event flag', 'error');
    } finally {
      setInternalBusyId(null);
    }
  };

  const cardSurface = isNight
    ? 'relative rounded-3xl bg-[#111b31]/75 backdrop-blur-2xl border border-white/[0.12] shadow-[0_20px_50px_-20px_rgba(2,6,23,0.8),inset_0_1px_0_rgba(255,255,255,0.08)] text-slate-100 overflow-hidden'
    : 'relative rounded-3xl bg-white/85 backdrop-blur-2xl border border-white/90 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.18),inset_0_1px_0_rgba(255,255,255,0.95)] text-slate-900 overflow-hidden';

  const muted = isNight ? 'text-slate-400' : 'text-slate-500';

  const isRowBusy = (ev) =>
    internalBusyId === ev.id ||
    externalBusyId === ev.id ||
    externalBusyId === ev.rawId ||
    externalBusyId === `exp-${ev.rawId}` ||
    externalBusyId === `evt-${ev.rawId}`;

  const renderReceiptButton = (ev) =>
    ev.entryKind === 'OCR' ? (
      <button
        type="button"
        onClick={() => handleReceiptClick(ev)}
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition ${
          isNight
            ? 'bg-cyan-500/15 text-cyan-200 border-cyan-400/35 hover:bg-cyan-500/25'
            : 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
        }`}
        title="Open OCR receipt image and details"
      >
        <Eye className="h-3.5 w-3.5" />
        OCR
      </button>
    ) : (
      <button
        type="button"
        onClick={() => handleReceiptClick(ev)}
        className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
          isNight
            ? 'bg-white/[0.04] text-slate-300 border-white/10 hover:bg-white/[0.1]'
            : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
        }`}
        title="View manual entry details"
      >
        <FileText className="h-3.5 w-3.5" />
        MANUAL
      </button>
    );

  const renderReviewActions = (ev, fullWidthMobile = false) => {
    const isBusy = isRowBusy(ev);
    return (
      <div
        className={`flex flex-wrap items-center gap-1.5 ${
          fullWidthMobile ? 'w-full justify-between' : 'justify-end'
        }`}
      >
        <div className="flex items-center gap-1.5">
          {ev.approved ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 px-2.5 py-0.5 text-[11px] font-bold">
              <CheckCircle2 className="h-3 w-3" />
              Approved
            </span>
          ) : ev.rejected ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 text-rose-400 border border-rose-500/30 px-2.5 py-0.5 text-[11px] font-bold">
              <XCircle className="h-3 w-3" />
              Rejected
            </span>
          ) : (
            <>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleApprove(ev)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                  isNight
                    ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 hover:bg-emerald-500/25'
                    : 'bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                Approve
              </button>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => handleReject(ev)}
                className={`rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition disabled:opacity-50 ${
                  isNight
                    ? 'bg-white/[0.05] text-slate-300 border-white/15 hover:bg-white/[0.1]'
                    : 'bg-slate-100 text-slate-700 border-slate-200 hover:bg-slate-200'
                }`}
              >
                Reject
              </button>
            </>
          )}
        </div>

        <button
          type="button"
          disabled={isBusy}
          onClick={() => handleFlag(ev)}
          className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold transition disabled:opacity-50 ${
            ev.flagged
              ? 'bg-rose-600 text-white border-rose-500'
              : isNight
              ? 'bg-rose-500/15 text-rose-300 border-rose-500/30 hover:bg-rose-500/25'
              : 'bg-rose-50 text-rose-700 border-rose-200 hover:bg-rose-100'
          }`}
          title="Flag anomaly [!]"
        >
          <Flag className="h-3 w-3" />
          {ev.flagged ? 'Flagged' : 'Flag [!]'}
        </button>
      </div>
    );
  };

  return (
    <div className={cardSurface}>
      <div
        className={`px-4 sm:px-5 py-4 border-b flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
          isNight ? 'border-white/10' : 'border-slate-200/80'
        }`}
      >
        <div>
          <h3 className="text-base font-extrabold tracking-tight">
            Expense &amp; Odometer Timeline{tripId ? ` (Trip #${tripId})` : ''}
          </h3>
          <p className={`text-xs mt-0.5 ${muted}`}>
            {filtered.length} of {normalized.length} entries · Tap OCR for receipt image or MANUAL for details
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center gap-1.5 flex-1 sm:flex-initial">
            <Filter className={`h-3.5 w-3.5 shrink-0 ${muted}`} />
            <select
              value={typeFilter}
              onChange={(e) => setTypeFilter(e.target.value)}
              className={`w-full sm:w-auto rounded-xl border px-3 py-1.5 text-xs font-semibold focus:outline-none focus:ring-2 ${
                isNight
                  ? 'bg-slate-950/60 border-white/15 text-white focus:ring-cyan-400/40'
                  : 'bg-white border-slate-200 text-slate-800 focus:ring-blue-500/30'
              }`}
            >
              {types.map((t) => (
                <option
                  key={t}
                  value={t}
                  className={isNight ? 'bg-slate-900 text-white' : 'bg-white text-slate-900'}
                >
                  {t === 'ALL' ? 'All Types' : t}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={() => setOnlyFlagged((v) => !v)}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
              onlyFlagged
                ? 'bg-rose-600 text-white border-rose-500'
                : isNight
                ? 'bg-white/[0.05] text-slate-200 border-white/15 hover:bg-white/[0.1]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <AlertTriangle className="h-3.5 w-3.5" />
            Flagged Only
          </button>

          <button
            type="button"
            onClick={fetchFromBackend}
            disabled={loading}
            className={`inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-50 ${
              isNight
                ? 'bg-white/[0.05] text-slate-200 border-white/15 hover:bg-white/[0.1]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
            title="Reload from backend"
          >
            <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>
      </div>

      {error && (
        <div className="px-4 sm:px-5 py-2.5 text-xs font-semibold text-rose-400 bg-rose-500/10 border-b border-rose-500/20">
          {error}
        </div>
      )}

      {/* Mobile & Tablet Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4 lg:hidden">
        {loading && filtered.length === 0 ? (
          <div className={`col-span-full py-8 text-center text-sm ${muted}`}>
            Loading timeline from backend...
          </div>
        ) : filtered.length === 0 ? (
          <div className={`col-span-full py-8 text-center text-sm ${muted}`}>
            No timeline entries match this filter.
          </div>
        ) : (
          filtered.map((ev) => (
            <div
              key={ev.id}
              className={`rounded-2xl border p-4 space-y-3 ${
                ev.flagged
                  ? isNight
                    ? 'border-rose-500/35 bg-rose-500/[0.09]'
                    : 'border-rose-200 bg-rose-50/70'
                  : isNight
                  ? 'border-white/10 bg-slate-950/45'
                  : 'border-slate-200 bg-slate-50/70'
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[10px] font-bold border ${
                        ev.type === 'FUEL'
                          ? isNight
                            ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                          : ev.type === 'TOLL'
                          ? isNight
                            ? 'bg-blue-500/15 text-cyan-300 border-cyan-400/25'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                          : isNight
                          ? 'bg-white/10 text-slate-200 border-white/15'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {ev.type}
                    </span>
                    <span className={`text-[11px] font-mono ${muted}`}>
                      {ev.timestampLabel}
                    </span>
                  </div>
                  <p className="text-xs font-bold mt-1.5 break-words">{ev.details}</p>
                  {ev.location && (
                    <p className={`text-[11px] inline-flex items-center gap-1 mt-0.5 ${muted}`}>
                      <MapPin className="h-3 w-3 shrink-0" />
                      {ev.location}
                    </p>
                  )}
                </div>
                {renderReceiptButton(ev)}
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                <div
                  className={`rounded-xl border px-3 py-2 ${
                    isNight ? 'border-white/10 bg-slate-950/50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <span className={`block text-[10px] font-sans ${muted}`}>Amount</span>
                  <span className="font-bold">
                    {ev.amount !== null ? formatInr(ev.amount) : '—'}
                  </span>
                </div>
                <div
                  className={`rounded-xl border px-3 py-2 ${
                    isNight ? 'border-white/10 bg-slate-950/50' : 'border-slate-200 bg-white'
                  }`}
                >
                  <span className={`block text-[10px] font-sans ${muted}`}>Odometer</span>
                  <span className="font-bold">
                    {ev.odometerKm !== null ? `${ev.odometerKm.toLocaleString('en-IN')} km` : '—'}
                  </span>
                </div>
              </div>

              {ev.flagged && ev.flagReason && (
                <p className="text-[11px] text-rose-400">{ev.flagReason}</p>
              )}

              <div className="pt-2 border-t border-current/10">
                {renderReviewActions(ev, true)}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-sm text-left">
          <thead
            className={`text-[11px] font-semibold uppercase tracking-wide ${muted} ${
              isNight ? 'bg-white/[0.04]' : 'bg-slate-50/90'
            }`}
          >
            <tr>
              <th className="px-4 py-3 whitespace-nowrap">Timestamp</th>
              <th className="px-4 py-3">Type</th>
              <th className="px-4 py-3">Details</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Amount (₹)</th>
              <th className="px-4 py-3 text-right whitespace-nowrap">Odometer (km)</th>
              <th className="px-4 py-3 text-center">Receipt</th>
              <th className="px-4 py-3 text-right">Review</th>
            </tr>
          </thead>

          <tbody className={`divide-y ${isNight ? 'divide-white/10' : 'divide-slate-100'}`}>
            {loading && filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className={`px-4 py-10 text-center text-sm ${muted}`}>
                  Loading timeline from backend...
                </td>
              </tr>
            ) : filtered.length === 0 ? (
              <tr>
                <td colSpan={7} className={`px-4 py-10 text-center text-sm ${muted}`}>
                  No timeline entries match this filter.
                </td>
              </tr>
            ) : (
              filtered.map((ev) => (
                <tr
                  key={ev.id}
                  className={`transition ${
                    ev.flagged
                      ? isNight
                        ? 'bg-rose-500/[0.08] hover:bg-rose-500/[0.13]'
                        : 'bg-rose-50/70 hover:bg-rose-50'
                      : isNight
                      ? 'hover:bg-white/[0.03]'
                      : 'hover:bg-slate-50/80'
                  }`}
                >
                  <td className="px-4 py-3.5 text-xs font-mono whitespace-nowrap">
                    {ev.timestampLabel}
                  </td>

                  <td className="px-4 py-3.5 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-lg px-2 py-0.5 text-[11px] font-bold border ${
                        ev.type === 'FUEL'
                          ? isNight
                            ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
                            : 'bg-amber-50 text-amber-800 border-amber-200'
                          : ev.type === 'TOLL'
                          ? isNight
                            ? 'bg-blue-500/15 text-cyan-300 border-cyan-400/25'
                            : 'bg-blue-50 text-blue-700 border-blue-200'
                          : isNight
                          ? 'bg-white/10 text-slate-200 border-white/15'
                          : 'bg-slate-100 text-slate-700 border-slate-200'
                      }`}
                    >
                      {ev.type}
                    </span>
                  </td>

                  <td className="px-4 py-3.5 min-w-[180px]">
                    <p className="text-xs font-semibold">{ev.details}</p>
                    {ev.location && (
                      <p className={`text-[11px] inline-flex items-center gap-1 mt-0.5 ${muted}`}>
                        <MapPin className="h-3 w-3" />
                        {ev.location}
                      </p>
                    )}
                    {ev.flagged && ev.flagReason && (
                      <p className="text-[11px] text-rose-400 mt-0.5">{ev.flagReason}</p>
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-right font-mono text-xs font-bold whitespace-nowrap">
                    {ev.amount !== null ? formatInr(ev.amount) : '—'}
                  </td>

                  <td className="px-4 py-3.5 text-right font-mono text-xs whitespace-nowrap">
                    {ev.odometerKm !== null ? (
                      <span className="inline-flex items-center gap-1">
                        <Gauge className={`h-3.5 w-3.5 ${muted}`} />
                        {ev.odometerKm.toLocaleString('en-IN')}
                      </span>
                    ) : (
                      '—'
                    )}
                  </td>

                  <td className="px-4 py-3.5 text-center whitespace-nowrap">
                    {renderReceiptButton(ev)}
                  </td>

                  <td className="px-4 py-3.5 text-right whitespace-nowrap">
                    {renderReviewActions(ev, false)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <ReceiptDetailsModal
        item={popupReceipt}
        isNight={isNight}
        onClose={() => setPopupReceipt(null)}
      />
    </div>
  );
}