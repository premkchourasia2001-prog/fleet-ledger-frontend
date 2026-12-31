import { useEffect, useRef, useState, useCallback } from 'react';
import { ownerApi } from '../api/client';

function extractVehicles(res) {
  if (Array.isArray(res)) return res;
  if (Array.isArray(res?.vehicles)) return res.vehicles;
  if (Array.isArray(res?.content)) return res.content;
  if (Array.isArray(res?.data)) return res.data;
  return [];
}

function toTimestampMs(val) {
  if (!val) return 0;
  const ms = new Date(val).getTime();
  return Number.isFinite(ms) ? ms : 0;
}

function extractCoords(obj) {
  if (!obj || typeof obj !== 'object') return { lat: null, lng: null };
  const rawLat =
    obj.lat ??
    obj.latitude ??
    obj.lastLat ??
    obj.lastLatitude ??
    obj.gpsLat ??
    obj.coords?.lat ??
    obj.coords?.latitude ??
    null;
  const rawLng =
    obj.lng ??
    obj.longitude ??
    obj.lastLng ??
    obj.lastLongitude ??
    obj.gpsLng ??
    obj.coords?.lng ??
    obj.coords?.longitude ??
    null;

  const lat = rawLat === '' || rawLat == null ? null : Number(rawLat);
  const lng = rawLng === '' || rawLng == null ? null : Number(rawLng);
  return {
    lat: Number.isFinite(lat) ? lat : null,
    lng: Number.isFinite(lng) ? lng : null,
  };
}

function mergeVehiclePing(vehicle, msg) {
  const incomingCoords = extractCoords(msg);
  const existingCoords = extractCoords(vehicle);

  const lat = incomingCoords.lat ?? existingCoords.lat;
  const lng = incomingCoords.lng ?? existingCoords.lng;
  const speedKmph =
    msg?.speedKmph ??
    msg?.speed ??
    vehicle?.speedKmph ??
    vehicle?.lastSpeedKmh ??
    null;

  const incomingTs =
    msg?.recordedAt ?? msg?.timestamp ?? msg?.updatedAt ?? msg?.lastLocationAt ?? null;
  const existingTs =
    vehicle?.lastLocationAt ?? vehicle?.recordedAt ?? vehicle?.timestamp ?? null;
  const newestTs =
    toTimestampMs(incomingTs) >= toTimestampMs(existingTs)
      ? incomingTs || existingTs
      : existingTs || incomingTs;

  return {
    ...vehicle,
    ...msg,
    id: vehicle?.id ?? msg?.vehicleId ?? msg?.id,
    lat,
    lng,
    lastLat: lat,
    lastLng: lng,
    speedKmph,
    lastSpeedKmh: speedKmph,
    lastLocationAt: newestTs,
  };
}

function mergeTelemetrySnapshot(prev, incoming) {
  if (!incoming || typeof incoming !== 'object') return prev;
  const base = prev && typeof prev === 'object' ? prev : {};
  const coords = extractCoords(incoming);
  const prevCoords = extractCoords(base);

  const prevWaypoints = Array.isArray(base.waypoints) ? base.waypoints : [];
  const nextWaypoints = Array.isArray(incoming.waypoints)
    ? incoming.waypoints
    : Array.isArray(incoming.pings)
    ? incoming.pings
    : prevWaypoints;

  const prevExpenses = Array.isArray(base.expenses) ? base.expenses : [];
  const nextExpenses = Array.isArray(incoming.expenses) ? incoming.expenses : prevExpenses;

  const incomingTs =
    incoming.recordedAt ??
    incoming.timestamp ??
    incoming.updatedAt ??
    incoming.lastTelemetryAt ??
    null;
  const prevTs =
    base.recordedAt ?? base.timestamp ?? base.updatedAt ?? base.lastTelemetryAt ?? null;
  const keepIncomingCoords =
    coords.lat !== null &&
    coords.lng !== null &&
    (prevCoords.lat === null || toTimestampMs(incomingTs) >= toTimestampMs(prevTs));

  return {
    ...base,
    ...incoming,
    lat: keepIncomingCoords ? coords.lat : prevCoords.lat,
    lng: keepIncomingCoords ? coords.lng : prevCoords.lng,
    waypoints: nextWaypoints,
    expenses: nextExpenses,
    timeline: Array.isArray(incoming.timeline)
      ? incoming.timeline
      : Array.isArray(incoming.events)
      ? incoming.events
      : base.timeline ?? [],
  };
}

export function useLiveFleetTracking({ tripId = null, pollMs = 15000, enabled = true } = {}) {
  const [vehicles, setVehicles] = useState([]);
  const [tripTelemetry, setTripTelemetry] = useState(null);
  const [transport, setTransport] = useState('polling'); // 'ws' | 'polling'
  const [lastTick, setLastTick] = useState(null);
  const [error, setError] = useState(null);

  const wsRef = useRef(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const refreshSnapshot = useCallback(async () => {
    try {
      const [vehRes, locRes, expRes] = await Promise.all([
        ownerApi.listVehicles().catch(() => null),
        tripId && typeof ownerApi.getTripLocation === 'function'
          ? ownerApi.getTripLocation(tripId).catch(() => null)
          : Promise.resolve(null),
        tripId && typeof ownerApi.getTripExpenses === 'function'
          ? ownerApi.getTripExpenses(tripId).catch(() => null)
          : Promise.resolve(null),
      ]);

      if (!mountedRef.current) return;

      const nextVehicles = extractVehicles(vehRes);
      if (nextVehicles.length > 0 || Array.isArray(vehRes)) {
        setVehicles((prev) => {
          if (nextVehicles.length === 0) return prev;
          const prevById = new Map(prev.map((v) => [String(v.id ?? ''), v]));
          return nextVehicles.map((v) => {
            const old = prevById.get(String(v.id ?? ''));
            return old ? mergeVehiclePing(old, v) : mergeVehiclePing({}, v);
          });
        });
      }

      const expensesList = Array.isArray(expRes)
        ? expRes
        : Array.isArray(expRes?.expenses)
        ? expRes.expenses
        : null;

      if (locRes || expensesList) {
        setTripTelemetry((prev) =>
          mergeTelemetrySnapshot(prev, {
            ...(locRes && typeof locRes === 'object' ? locRes : {}),
            ...(expensesList ? { expenses: expensesList } : {}),
          })
        );
      }

      setLastTick(new Date());
      setError(null);
    } catch (err) {
      if (!mountedRef.current) return;
      setError(err?.message || 'Live tracking refresh failed');
    }
  }, [tripId]);

  useEffect(() => {
    if (!enabled) return undefined;

    let cancelled = false;
    let wsDisabled = false;
    let ws = null;

    refreshSnapshot();
    const intervalId = setInterval(() => {
      if (!cancelled) refreshSnapshot();
    }, pollMs);

    const cleanupSocket = () => {
      if (ws) {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        if (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING) {
          try {
            ws.close();
          } catch {
            // Ignore close errors
          }
        }
        ws = null;
      }
      if (wsRef.current) wsRef.current = null;
    };

    const fallbackToPolling = () => {
      if (cancelled || wsDisabled) return;
      wsDisabled = true;
      setTransport('polling');
      cleanupSocket();
    };

    if (typeof ownerApi.openTrackingSocket === 'function') {
      try {
        ws = ownerApi.openTrackingSocket('/ws/tracking');
        wsRef.current = ws;

        ws.onopen = () => {
          if (cancelled || wsDisabled) return;
          setTransport('ws');
          try {
            ws.send(
              JSON.stringify(
                tripId ? { type: 'SUBSCRIBE_TRIP', tripId } : { type: 'SUBSCRIBE_OWNER_FLEET' }
              )
            );
          } catch {
            fallbackToPolling();
          }
        };

        ws.onmessage = (event) => {
          if (cancelled || wsDisabled) return;
          try {
            const msg = JSON.parse(event.data);
            if (!mountedRef.current) return;
            setLastTick(new Date());

            if (Array.isArray(msg?.vehicles)) {
              setVehicles((prev) => {
                const prevById = new Map(prev.map((v) => [String(v.id ?? ''), v]));
                return msg.vehicles.map((v) => {
                  const old = prevById.get(String(v.id ?? v.vehicleId ?? ''));
                  return old ? mergeVehiclePing(old, v) : mergeVehiclePing({}, v);
                });
              });
            } else if (msg?.vehicleId != null || msg?.id != null || msg?.registrationNumber) {
              setVehicles((prev) => {
                const idx = prev.findIndex(
                  (v) =>
                    String(v.id) === String(msg.vehicleId ?? msg.id) ||
                    (msg.registrationNumber &&
                      v.registrationNumber === msg.registrationNumber)
                );
                if (idx === -1) return prev;
                const next = [...prev];
                next[idx] = mergeVehiclePing(next[idx], msg);
                return next;
              });
            }

            if (tripId && String(msg?.tripId ?? '') === String(tripId)) {
              setTripTelemetry((prev) => {
                const next = mergeTelemetrySnapshot(prev, msg);
                const coords = extractCoords(msg);
                const msgType = String(msg?.type ?? msg?.eventType ?? '').toUpperCase();
                if (coords.lat !== null && coords.lng !== null) {
                  const pingEntry = {
                    id: msg?.pingId ?? msg?.id ?? `ws-${Date.now()}`,
                    lat: coords.lat,
                    lng: coords.lng,
                    speedKmph: msg?.speedKmph ?? msg?.speed ?? null,
                    recordedAt: msg?.recordedAt ?? msg?.timestamp ?? new Date().toISOString(),
                    label: msg?.label ?? msg?.location ?? 'Live Ping',
                  };
                  next.waypoints = [...(next.waypoints || []), pingEntry];
                }
                if (msg?.expense && typeof msg.expense === 'object') {
                  next.expenses = [msg.expense, ...(next.expenses || [])];
                } else if (msgType.includes('EXPENSE') && coords.lat !== null && coords.lng !== null) {
                  next.expenses = [msg, ...(next.expenses || [])];
                }
                return next;
              });
            }
          } catch {
            // Ignore non-JSON heartbeat frames
          }
        };

        ws.onerror = fallbackToPolling;
        ws.onclose = fallbackToPolling;
      } catch {
        fallbackToPolling();
      }
    }

    return () => {
      cancelled = true;
      clearInterval(intervalId);
      cleanupSocket();
    };
  }, [enabled, tripId, pollMs, refreshSnapshot]);

  return { vehicles, tripTelemetry, transport, lastTick, error, refreshSnapshot };
}

export default useLiveFleetTracking;