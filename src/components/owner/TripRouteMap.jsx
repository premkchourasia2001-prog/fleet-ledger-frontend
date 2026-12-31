import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Truck,
  MapPin,
  Navigation,
  ZoomIn,
  ZoomOut,
  LocateFixed,
  Layers,
  Clock,
  Search,
  X,
  Receipt,
  Route,
  AlertTriangle,
} from 'lucide-react';
import { useTheme } from '../../context/ThemeContext';

const TILE_LAYERS = {
  esriStreet: {
    label: 'Road Map',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
  satellite: {
    label: 'Satellite',
    url: 'https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',
    attribution: '&copy; Esri',
  },
  street: {
    label: 'OSM Street',
    url: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  },
};

const LAYER_CYCLE = ['esriStreet', 'satellite', 'street'];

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

function toNumberOrNull(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(String(v).trim());
  return Number.isFinite(n) ? n : null;
}

function isValidLatLng(lat, lng) {
  return (
    lat !== null &&
    lng !== null &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180 &&
    !(lat === 0 && lng === 0)
  );
}

function extractLatLng(item) {
  if (!item || typeof item !== 'object') return { lat: null, lng: null };
  const lat = toNumberOrNull(
    item.lat ??
      item.latitude ??
      item.lastLatitude ??
      item.gpsLat ??
      item.gpsLatitude ??
      item.locationLat ??
      item.currentLat ??
      item.expenseLat ??
      item.latLng?.[0] ??
      item.coords?.lat ??
      item.coords?.latitude ??
      item.location?.lat ??
      item.location?.latitude ??
      item.raw?.lat ??
      item.raw?.latitude ??
      item.raw?.gpsLat ??
      item.raw?.expenseLat
  );
  const lng = toNumberOrNull(
    item.lng ??
      item.longitude ??
      item.lastLongitude ??
      item.gpsLng ??
      item.gpsLongitude ??
      item.locationLng ??
      item.currentLng ??
      item.expenseLng ??
      item.latLng?.[1] ??
      item.coords?.lng ??
      item.coords?.longitude ??
      item.location?.lng ??
      item.location?.longitude ??
      item.raw?.lng ??
      item.raw?.longitude ??
      item.raw?.gpsLng ??
      item.raw?.expenseLng
  );
  return isValidLatLng(lat, lng) ? { lat, lng } : { lat: null, lng: null };
}

function formatTimeLabel(val) {
  if (!val) return '';
  const d = new Date(val);
  if (Number.isNaN(d.getTime())) return String(val);
  return d.toLocaleTimeString('en-IN', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

function formatRouteDuration(seconds) {
  const mins = Math.round(Number(seconds || 0) / 60);
  if (mins <= 0) return '';
  return mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
}

function classifyKind(item, defaultKind = 'ping') {
  const raw = String(
    item?.type ?? item?.category ?? item?.eventType ?? item?.status ?? item?.kind ?? ''
  ).toUpperCase();
  if (/BLOCK|CLOSURE|CLOSED|BARRIER|JAM|ACCIDENT|HAZARD|THEFT|DROP|WARN|FLAG/.test(raw)) {
    return 'hazard';
  }
  if (/EXPENSE|FUEL|DIESEL|TOLL|FOOD|OCR|RECEIPT|PAYMENT/.test(raw)) {
    return 'expense';
  }
  return defaultKind;
}

function pinSymbol(kind, item) {
  if (kind === 'expense') return '💳';
  if (kind === 'hazard') {
    const raw = String(
      item?.type ?? item?.category ?? item?.eventType ?? item?.label ?? ''
    ).toUpperCase();
    if (/BLOCK|CLOSURE|CLOSED|BARRIER/.test(raw)) return '⛔';
    if (/CONSTRUCTION|DIVERSION|ROADWORK/.test(raw)) return '🚧';
    return '⚠️';
  }
  return '📍';
}

function escapeHtml(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

async function geocodePlaceText(text, signal) {
  const trimmed = String(text || '').trim();
  if (trimmed.length < 2) return null;

  try {
    const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
      trimmed
    )}&limit=1&lang=en&lat=23.7957&lon=86.4304`;
    const res = await fetch(photonUrl, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      const first = data?.features?.[0];
      if (first) {
        const [lng, lat] = first.geometry?.coordinates || [];
        const p = first.properties || {};
        const name = [p.name, p.city || p.district, p.state, p.country]
          .filter(Boolean)
          .filter((v, i, arr) => arr.indexOf(v) === i)
          .join(', ');
        if (Number.isFinite(Number(lat)) && Number.isFinite(Number(lng))) {
          return { name: name || trimmed, lat: Number(lat), lng: Number(lng) };
        }
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError') return null;
  }

  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=in&q=${encodeURIComponent(
      trimmed
    )}`;
    const res = await fetch(nomUrl, {
      signal,
      headers: { Accept: 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      const item = Array.isArray(data) ? data[0] : null;
      if (item && Number.isFinite(Number(item.lat)) && Number.isFinite(Number(item.lon))) {
        return {
          name: item.display_name || item.name || trimmed,
          lat: Number(item.lat),
          lng: Number(item.lon),
        };
      }
    }
  } catch (err) {
    if (err?.name === 'AbortError') return null;
  }

  return null;
}

function PlaceAutocompleteInput({
  label,
  placeholder,
  value,
  onChangeText,
  onSelectPlace,
  inputClass,
  cardClass,
  isNight,
}) {
  const [query, setQuery] = useState(value || '');
  const [results, setResults] = useState([]);
  const [open, setOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState('');

  const wrapperRef = useRef(null);
  const suppressNextSearchRef = useRef(false);

  useEffect(() => {
    setQuery(value || '');
  }, [value]);

  useEffect(() => {
    const onDocClick = (e) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target)) {
        setOpen(false);
        setIsFocused(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, []);

  useEffect(() => {
    const trimmed = String(query || '').trim();
    if (!isFocused || suppressNextSearchRef.current) {
      suppressNextSearchRef.current = false;
      return;
    }

    if (trimmed.length < 2) {
      setResults([]);
      setSearchError('');
      setSearching(false);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setSearching(true);
      setSearchError('');

      try {
        const photonUrl = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          trimmed
        )}&limit=6&lang=en&lat=23.7957&lon=86.4304`;
        const photonRes = await fetch(photonUrl, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });

        if (photonRes.ok) {
          const data = await photonRes.json();
          const features = Array.isArray(data?.features) ? data.features : [];
          if (features.length > 0) {
            const parsed = features
              .map((f, idx) => {
                const p = f?.properties || {};
                const [lng, lat] = f?.geometry?.coordinates || [];
                const parts = [
                  p.name,
                  p.street,
                  p.city || p.district,
                  p.state,
                  p.country,
                ].filter(Boolean);
                const uniqueParts = [...new Set(parts)];
                return {
                  id: `photon-${p.osm_id ?? idx}-${lat}-${lng}`,
                  name: uniqueParts.join(', '),
                  lat: Number(lat),
                  lng: Number(lng),
                  type: p.osm_value || p.type || '',
                };
              })
              .filter((r) => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lng));

            setResults(parsed);
            setOpen(true);
            return;
          }
        }

        const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&addressdetails=1&limit=6&countrycodes=in&q=${encodeURIComponent(
          trimmed
        )}`;
        const nomRes = await fetch(nomUrl, {
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });

        if (!nomRes.ok) {
          throw new Error(`Search failed (${nomRes.status})`);
        }

        const nomData = await nomRes.json();
        const nomParsed = (Array.isArray(nomData) ? nomData : [])
          .map((item) => ({
            id: `nom-${item.place_id}`,
            name: item.display_name || item.name,
            lat: Number(item.lat),
            lng: Number(item.lon),
            type: item.type || '',
          }))
          .filter((r) => r.name && Number.isFinite(r.lat) && Number.isFinite(r.lng));

        setResults(nomParsed);
        setOpen(true);
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setResults([]);
        setSearchError('Live location search unavailable (blocked or rate-limited).');
        setOpen(true);
      } finally {
        setSearching(false);
      }
    }, 280);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query, isFocused]);

  return (
    <div ref={wrapperRef} className="relative flex-1 min-w-[180px]">
      <div className="relative flex items-center">
        <Search className="h-3.5 w-3.5 opacity-60 absolute left-2.5 pointer-events-none" />
        <input
          type="text"
          value={query}
          onFocus={() => {
            setIsFocused(true);
            if (results.length > 0 || String(query || '').trim().length >= 2) {
              setOpen(true);
            }
          }}
          onBlur={() => {
            setTimeout(() => {
              setOpen(false);
              setIsFocused(false);
            }, 150);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              setOpen(false);
              setIsFocused(false);
            }
          }}
          onChange={(e) => {
            const val = e.target.value;
            setQuery(val);
            setIsFocused(true);
            setOpen(true);
            onChangeText?.(val);
          }}
          placeholder={placeholder || label}
          aria-label={label}
          className={`${inputClass} pl-8 pr-7`}
        />
        {query && (
          <button
            type="button"
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => {
              suppressNextSearchRef.current = true;
              setQuery('');
              setResults([]);
              setSearchError('');
              setOpen(false);
              onChangeText?.('');
              onSelectPlace?.(null);
            }}
            className="absolute right-2 opacity-60 hover:opacity-100"
            aria-label={`Clear ${label}`}
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {open && (searching || searchError || results.length > 0 || query.trim().length >= 2) && (
        <div
          className={`absolute left-0 right-0 top-full mt-1.5 z-[950] rounded-xl border max-h-60 overflow-y-auto ${cardClass}`}
        >
          {searching && (
            <p className="px-3 py-2 text-[11px] opacity-70">Searching live places...</p>
          )}
          {!searching && searchError && (
            <p className="px-3 py-2 text-[11px] text-rose-500">{searchError}</p>
          )}
          {!searching && !searchError && results.length === 0 && query.trim().length >= 2 && (
            <p className="px-3 py-2 text-[11px] opacity-70">No matching places found.</p>
          )}
          {!searching &&
            results.map((item) => (
              <button
                key={item.id}
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  suppressNextSearchRef.current = true;
                  setQuery(item.name);
                  setResults([]);
                  setOpen(false);
                  setIsFocused(false);
                  onSelectPlace?.({
                    name: item.name,
                    lat: item.lat,
                    lng: item.lng,
                  });
                }}
                className={`w-full text-left px-3 py-2 text-[11px] transition border-b last:border-b-0 flex items-start justify-between gap-2 ${
                  isNight
                    ? 'border-white/10 hover:bg-blue-500/15'
                    : 'border-slate-200/80 hover:bg-blue-50'
                }`}
              >
                <span className="font-semibold line-clamp-2">{item.name}</span>
                {item.type && (
                  <span
                    className={`text-[9px] uppercase px-1.5 py-0.5 rounded shrink-0 ${
                      isNight
                        ? 'bg-blue-500/15 text-blue-300'
                        : 'bg-blue-100 text-blue-700'
                    }`}
                  >
                    {item.type}
                  </span>
                )}
              </button>
            ))}
        </div>
      )}
    </div>
  );
}

export default function TripRouteMap({
  trip = null,
  waypoints = [],
  timeline = [],
  expenses = [],
  currentLocation = null,
  loading = false,
  error = null,
  onSelectWaypoint,
  onRouteChange,
}) {
  const { isNight } = useSafeTheme();

  const mapContainerRef = useRef(null);
  const mapRef = useRef(null);
  const tileLayerRef = useRef(null);
  const overlayGroupRef = useRef(null);
  const fittedRouteKeyRef = useRef('');
  const prevLatestPingKeyRef = useRef('');

  const [mapMode, setMapMode] = useState('esriStreet');
  const [tileBlocked, setTileBlocked] = useState(false);
  const [showLabels, setShowLabels] = useState(true);
  const [showExpenseAmounts, setShowExpenseAmounts] = useState(true);
  const [selectedId, setSelectedId] = useState(null);
  const [hoveredPoint, setHoveredPoint] = useState(null);
  const [lastPushedBanner, setLastPushedBanner] = useState(null);
  const [showUnpinned, setShowUnpinned] = useState(false);
  const [routes, setRoutes] = useState([]);
  const [activeRouteIdx, setActiveRouteIdx] = useState(0);

  const [sourceText, setSourceText] = useState(trip?.origin || '');
  const [destText, setDestText] = useState(trip?.destination || '');
  const [sourcePlace, setSourcePlace] = useState(null);
  const [destPlace, setDestPlace] = useState(null);

  useEffect(() => {
    const nextOrigin = String(trip?.origin || '').trim();
    const nextDest = String(trip?.destination || '').trim();

    setSelectedId(null);
    setHoveredPoint(null);
    setLastPushedBanner(null);
    setShowUnpinned(false);
    setActiveRouteIdx(0);
    setSourceText(nextOrigin);
    setDestText(nextDest);
    fittedRouteKeyRef.current = '';
    prevLatestPingKeyRef.current = '';

    const controller = new AbortController();
    Promise.all([
      nextOrigin ? geocodePlaceText(nextOrigin, controller.signal) : Promise.resolve(null),
      nextDest ? geocodePlaceText(nextDest, controller.signal) : Promise.resolve(null),
    ]).then(([src, dst]) => {
      if (controller.signal.aborted) return;
      setSourcePlace(src);
      setDestPlace(dst);
    });

    return () => controller.abort();
  }, [trip?.id, trip?.origin, trip?.destination]);

  const { points, unpinnedExpenses } = useMemo(() => {
    const merged = [];
    const unpinned = [];
    const seen = new Set();

    const pushExpense = (item, idx) => {
      const rawTime =
        item?.time ||
        item?.timestampLabel ||
        item?.recordedAt ||
        item?.createdAt ||
        item?.timestamp ||
        item?.updatedAt ||
        '';
      const label =
        item?.label ||
        item?.name ||
        item?.category ||
        item?.expenseType ||
        item?.merchantName ||
        item?.location ||
        `Expense #${item?.id ?? idx}`;
      const amount = toNumberOrNull(item?.amount ?? item?.amountInr);
      const { lat, lng } = extractLatLng(item);

      if (lat === null || lng === null) {
        unpinned.push({
          id: `unpinned-exp-${item?.id ?? idx}`,
          label,
          amount,
          time: formatTimeLabel(rawTime),
          location: item?.location || item?.city || '',
          raw: item,
        });
        return;
      }

      const key = `expense-${item?.id ?? ''}-${lat.toFixed(5)}-${lng.toFixed(5)}-${rawTime}`;
      if (seen.has(key)) return;
      seen.add(key);

      const tsMs = rawTime ? new Date(rawTime).getTime() : 0;
      merged.push({
        id: `expense-${item?.id ?? `${lat.toFixed(4)}_${lng.toFixed(4)}_${idx}`}`,
        kind: 'expense',
        symbol: '💳',
        label,
        amount,
        time: formatTimeLabel(rawTime),
        tsMs: Number.isFinite(tsMs) ? tsMs : 0,
        speedKmph: null,
        lat,
        lng,
        raw: item,
      });
    };

    (Array.isArray(expenses) ? expenses : []).forEach((exp, idx) => pushExpense(exp, idx + 1));

    const pingSources = [
      waypoints,
      trip?.waypoints,
      trip?.routePoints,
      trip?.locationPings,
      trip?.pings,
      trip?.locations,
      timeline,
    ];
    const pingList = pingSources.find((arr) => Array.isArray(arr) && arr.length > 0) || [];

    pingList.forEach((wp, idx) => {
      const { lat, lng } = extractLatLng(wp);
      if (lat === null || lng === null) return;
      const rawTime =
        wp?.time ||
        wp?.timestampLabel ||
        wp?.recordedAt ||
        wp?.createdAt ||
        wp?.timestamp ||
        wp?.updatedAt ||
        '';
      const kind = classifyKind(wp, 'ping');
      const label =
        wp?.label ||
        wp?.name ||
        wp?.category ||
        wp?.location ||
        wp?.source ||
        (kind === 'hazard' ? 'Road Alert' : `Ping ${idx + 1}`);

      const key = `${kind}-${wp?.id ?? ''}-${lat.toFixed(5)}-${lng.toFixed(5)}-${rawTime}`;
      if (seen.has(key)) return;
      seen.add(key);

      const tsMs = rawTime ? new Date(rawTime).getTime() : 0;
      merged.push({
        id: `${kind}-${wp?.id ?? `${lat.toFixed(4)}_${lng.toFixed(4)}_${idx + 1}`}`,
        kind,
        symbol: pinSymbol(kind, wp),
        label,
        amount: toNumberOrNull(wp?.amount ?? wp?.amountInr),
        time: formatTimeLabel(rawTime),
        tsMs: Number.isFinite(tsMs) ? tsMs : 0,
        speedKmph: toNumberOrNull(wp?.speedKmph ?? wp?.speed),
        lat,
        lng,
        raw: wp,
      });
    });

    return { points: merged, unpinnedExpenses: unpinned };
  }, [expenses, waypoints, trip, timeline]);

  const truckPoint = useMemo(() => {
    const latestPingFromList = [...points]
      .filter((p) => p.kind === 'ping')
      .sort((a, b) => b.tsMs - a.tsMs)[0];

    const loc = currentLocation || trip?.currentLocation || trip?.latestPing || null;
    const direct = extractLatLng(loc);
    const tripFallback = extractLatLng(trip);
    const lat = direct.lat ?? tripFallback.lat ?? latestPingFromList?.lat ?? null;
    const lng = direct.lng ?? tripFallback.lng ?? latestPingFromList?.lng ?? null;

    if (lat === null || lng === null) return null;

    const rawTime =
      loc?.timestampLabel ||
      loc?.recordedAt ||
      loc?.updatedAt ||
      loc?.timestamp ||
      trip?.lastTelemetryAt ||
      latestPingFromList?.raw?.recordedAt ||
      latestPingFromList?.raw?.timestamp ||
      '';

    return {
      lat,
      lng,
      latText: lat.toFixed(4),
      lngText: lng.toFixed(4),
      speedKmph: toNumberOrNull(loc?.speedKmph ?? trip?.speedKmph ?? latestPingFromList?.speedKmph),
      label: loc?.label || loc?.city || loc?.location || trip?.currentCity || '',
      vehicleLabel:
        loc?.vehicleLabel ||
        trip?.vehicleRegistration ||
        trip?.registrationNumber ||
        trip?.vehicleNumber ||
        `Trip #${trip?.id ?? ''}`,
      timestamp: formatTimeLabel(rawTime),
    };
  }, [currentLocation, trip, points]);

  const activePoint = useMemo(
    () => points.find((p) => p.id === selectedId) || null,
    [points, selectedId]
  );

  useEffect(() => {
    if (!truckPoint) return;
    const pingKey = `${truckPoint.lat.toFixed(5)},${truckPoint.lng.toFixed(5)}|${truckPoint.timestamp}`;
    if (!prevLatestPingKeyRef.current) {
      prevLatestPingKeyRef.current = pingKey;
      return;
    }
    if (pingKey === prevLatestPingKeyRef.current) return;
    prevLatestPingKeyRef.current = pingKey;

    setLastPushedBanner({
      latText: truckPoint.latText,
      lngText: truckPoint.lngText,
      time: truckPoint.timestamp || formatTimeLabel(new Date().toISOString()),
    });
    mapRef.current?.setView([truckPoint.lat, truckPoint.lng], Math.max(mapRef.current.getZoom(), 13), {
      animate: true,
    });
  }, [truckPoint]);

  const routeCoordsKey = useMemo(() => {
    const hasCustomRoute =
      sourcePlace &&
      destPlace &&
      isValidLatLng(sourcePlace.lat, sourcePlace.lng) &&
      isValidLatLng(destPlace.lat, destPlace.lng);

    const pathPts = hasCustomRoute
      ? [
          { lat: sourcePlace.lat, lng: sourcePlace.lng },
          ...(truckPoint ? [{ lat: truckPoint.lat, lng: truckPoint.lng }] : []),
          { lat: destPlace.lat, lng: destPlace.lng },
        ]
      : [...points];

    if (!hasCustomRoute && truckPoint) {
      const exists = pathPts.some(
        (p) =>
          Math.abs(p.lat - truckPoint.lat) < 1e-4 &&
          Math.abs(p.lng - truckPoint.lng) < 1e-4
      );
      if (!exists) pathPts.push({ lat: truckPoint.lat, lng: truckPoint.lng });
    }

    if (pathPts.length < 2) return '';
    return pathPts.map((p) => `${p.lng.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  }, [sourcePlace, destPlace, points, truckPoint?.lat, truckPoint?.lng]);

  useEffect(() => {
    if (!routeCoordsKey) {
      setRoutes([]);
      return;
    }

    const controller = new AbortController();
    const fallbackCoords = routeCoordsKey.split(';').map((pair) => {
      const [lng, lat] = pair.split(',').map(Number);
      return [lat, lng];
    });

    const parseOsrm = (data) => {
      const list = Array.isArray(data?.routes) ? data.routes : [];
      return list
        .map((r, idx) => {
          const line = r?.geometry?.coordinates;
          if (!Array.isArray(line) || line.length < 2) return null;
          return {
            label: idx === 0 ? 'Road Route' : `Alt Road ${idx + 1}`,
            coords: line.map(([lng, lat]) => [lat, lng]),
            distanceKm:
              typeof r?.distance === 'number' ? (r.distance / 1000).toFixed(1) : null,
            etaLabel:
              typeof r?.duration === 'number' ? formatRouteDuration(r.duration) : null,
            isFallback: false,
          };
        })
        .filter(Boolean);
    };

    const endpoints = [
      `https://router.project-osrm.org/route/v1/driving/${routeCoordsKey}?overview=full&alternatives=true&geometries=geojson`,
      `https://routing.openstreetmap.de/routed-car/route/v1/driving/${routeCoordsKey}?overview=full&alternatives=true&geometries=geojson`,
    ];

    (async () => {
      for (const url of endpoints) {
        try {
          const res = await fetch(url, { signal: controller.signal });
          if (!res.ok) continue;
          const data = await res.json();
          const parsed = parseOsrm(data);
          if (parsed.length > 0 && !controller.signal.aborted) {
            setRoutes(parsed);
            setActiveRouteIdx((prev) => (prev < parsed.length ? prev : 0));
            return;
          }
        } catch (err) {
          if (err?.name === 'AbortError') return;
        }
      }

      if (!controller.signal.aborted) {
        setRoutes([
          {
            label: 'Direct Line (Road API unavailable)',
            coords: fallbackCoords,
            distanceKm: null,
            etaLabel: null,
            isFallback: true,
          },
        ]);
      }
    })();

    return () => controller.abort();
  }, [routeCoordsKey]);

  useEffect(() => {
    if (!mapContainerRef.current || mapRef.current) return;

    const map = L.map(mapContainerRef.current, {
      center: [23.7957, 86.4304],
      zoom: 7,
      zoomControl: false,
      attributionControl: true,
    });

    const overlays = L.layerGroup().addTo(map);
    mapRef.current = map;
    overlayGroupRef.current = overlays;

    let observer = null;
    if (typeof ResizeObserver !== 'undefined') {
      observer = new ResizeObserver(() => {
        map.invalidateSize({ animate: false });
      });
      observer.observe(mapContainerRef.current);
    }

    return () => {
      observer?.disconnect();
      map.remove();
      mapRef.current = null;
      tileLayerRef.current = null;
      overlayGroupRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (tileLayerRef.current) {
      map.removeLayer(tileLayerRef.current);
      tileLayerRef.current = null;
    }

    setTileBlocked(false);
    const cfg = TILE_LAYERS[mapMode] || TILE_LAYERS.esriStreet;
    let errorCount = 0;

    const layer = L.tileLayer(cfg.url, {
      attribution: cfg.attribution,
      maxZoom: 19,
    });

    layer.on('tileload', () => {
      errorCount = 0;
      setTileBlocked(false);
    });

    layer.on('tileerror', () => {
      errorCount += 1;
      if (errorCount >= 3) {
        if (mapMode === 'esriStreet') setMapMode('satellite');
        else if (mapMode === 'street') setMapMode('esriStreet');
        else setTileBlocked(true);
      }
    });

    tileLayerRef.current = layer.addTo(map);
  }, [mapMode]);

  const focusLocation = useCallback((lat, lng, zoom = 14) => {
    if (!mapRef.current || !isValidLatLng(lat, lng)) return;
    mapRef.current.setView([lat, lng], Math.max(mapRef.current.getZoom(), zoom), {
      animate: true,
    });
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const overlays = overlayGroupRef.current;
    if (!map || !overlays) return;

    map.invalidateSize({ animate: false });
    overlays.clearLayers();
    const boundsPts = [];

    routes.forEach((rt, idx) => {
      if (idx === activeRouteIdx || !Array.isArray(rt.coords) || rt.coords.length < 2) return;
      const poly = L.polyline(rt.coords, {
        color: '#64748b',
        weight: 4,
        opacity: 0.65,
        dashArray: '8 8',
      });
      poly.on('click', () => setActiveRouteIdx(idx));
      poly.bindTooltip(
        `${rt.label || `Route ${idx + 1}`}${rt.distanceKm ? ` · ${rt.distanceKm} km` : ''}`
      );
      poly.addTo(overlays);
    });

    const activeRoute = routes[activeRouteIdx] || routes[0];
    if (activeRoute && Array.isArray(activeRoute.coords) && activeRoute.coords.length >= 2) {
      L.polyline(activeRoute.coords, {
        color: activeRoute.isFallback ? '#64748b' : '#2563eb',
        weight: activeRoute.isFallback ? 3 : 5,
        opacity: activeRoute.isFallback ? 0.75 : 0.95,
        dashArray: activeRoute.isFallback ? '8 8' : undefined,
      }).addTo(overlays);
    }

    if (sourcePlace && isValidLatLng(sourcePlace.lat, sourcePlace.lng)) {
      const srcLatLng = [sourcePlace.lat, sourcePlace.lng];
      boundsPts.push(srcLatLng);
      L.circleMarker(srcLatLng, {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: '#16a34a',
        fillOpacity: 1,
      })
        .bindTooltip(`Source: ${sourcePlace.name}`, {
          permanent: showLabels,
          direction: 'top',
        })
        .addTo(overlays);
    }

    if (destPlace && isValidLatLng(destPlace.lat, destPlace.lng)) {
      const dstLatLng = [destPlace.lat, destPlace.lng];
      boundsPts.push(dstLatLng);
      L.circleMarker(dstLatLng, {
        radius: 9,
        color: '#ffffff',
        weight: 2,
        fillColor: '#dc2626',
        fillOpacity: 1,
      })
        .bindTooltip(`Destination: ${destPlace.name}`, {
          permanent: showLabels,
          direction: 'top',
        })
        .addTo(overlays);
    }

    points.forEach((pt, idx) => {
      boundsPts.push([pt.lat, pt.lng]);
      const isSelected = activePoint?.id === pt.id;
      const isExpense = pt.kind === 'expense';
      const fill = isSelected
        ? '#0f172a'
        : pt.kind === 'hazard'
        ? '#dc2626'
        : isExpense
        ? '#b45309'
        : '#2563eb';

      const amtShort =
        isExpense && showExpenseAmounts && pt.amount != null
          ? `₹${Math.round(Number(pt.amount)).toLocaleString('en-IN')}`
          : '';

      const icon = L.divIcon({
        className: 'fleet-loc-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
          ${
            amtShort
              ? `<div style="background:#fef3c7;color:#78350f;border:1.5px solid #d97706;border-radius:8px;padding:1px 6px;font-size:10px;font-weight:900;white-space:nowrap;box-shadow:0 4px 10px rgba(15,23,42,0.22);margin-bottom:3px;">${escapeHtml(
                  amtShort
                )}</div>`
              : ''
          }
          <div style="width:${isSelected ? 38 : 34}px;height:${
          isSelected ? 38 : 34
        }px;border-radius:9999px;background:${fill};color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:14px;line-height:1;box-shadow:0 8px 20px rgba(15,23,42,0.45);transform:${
          isSelected ? 'scale(1.12)' : 'scale(1)'
        };">${escapeHtml(pt.symbol)}</div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      const marker = L.marker([pt.lat, pt.lng], {
        icon,
        zIndexOffset: isExpense ? 850 + idx : pt.kind === 'hazard' ? 950 : isSelected ? 1000 : 400,
      });

      marker.on('mouseover', () => setHoveredPoint(pt));
      marker.on('mouseout', () => setHoveredPoint((curr) => (curr?.id === pt.id ? null : curr)));
      marker.on('click', () => {
        setSelectedId(pt.id);
        setHoveredPoint(pt);
        focusLocation(pt.lat, pt.lng, 14);
        onSelectWaypoint?.(pt);
      });

      const amtPart = pt.amount != null ? ` · ₹${Number(pt.amount).toLocaleString('en-IN')}` : '';
      const timePart = pt.time ? ` @ ${pt.time}` : '';
      marker.bindTooltip(`${pt.symbol} ${pt.label}${amtPart}${timePart}`, {
        direction: 'top',
        opacity: 0.98,
      });
      marker.addTo(overlays);
    });

    if (truckPoint) {
      const truckLatLng = [truckPoint.lat, truckPoint.lng];
      boundsPts.push(truckLatLng);

      const truckIcon = L.divIcon({
        className: 'fleet-truck-pin',
        html: `<div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-50%);">
          <div style="width:42px;height:42px;border-radius:9999px;background:linear-gradient(135deg,#2563eb,#06b6d4);color:#fff;border:3px solid #fff;display:flex;align-items:center;justify-content:center;font-size:18px;line-height:1;box-shadow:0 8px 22px rgba(37,99,235,0.5);">🚚</div>
        </div>`,
        iconSize: [0, 0],
        iconAnchor: [0, 0],
      });

      L.marker(truckLatLng, { icon: truckIcon, zIndexOffset: 600 })
        .bindTooltip(
          `🚚 Last Pushed: ${truckPoint.vehicleLabel || 'Truck'} (${truckPoint.latText}, ${truckPoint.lngText})${
            truckPoint.timestamp ? ` @ ${truckPoint.timestamp}` : ''
          }`,
          { direction: 'top', opacity: 0.98 }
        )
        .on('click', () => {
          setSelectedId(null);
          focusLocation(truckPoint.lat, truckPoint.lng, 14);
        })
        .addTo(overlays);
    }

    const routeKey =
      sourcePlace && destPlace
        ? `${trip?.id ?? 'new'}:${sourcePlace.lat.toFixed(4)},${sourcePlace.lng.toFixed(
            4
          )}->${destPlace.lat.toFixed(4)},${destPlace.lng.toFixed(4)}`
        : boundsPts.length > 1
        ? `${trip?.id ?? 'new'}:pts:${boundsPts.length}`
        : '';

    if (routeKey && routeKey !== fittedRouteKeyRef.current) {
      fittedRouteKeyRef.current = routeKey;
      if (sourcePlace && destPlace) {
        map.fitBounds(boundsPts, { padding: [48, 48], maxZoom: 13 });
      } else if (boundsPts.length > 1) {
        map.fitBounds(boundsPts, { padding: [48, 48], maxZoom: 15 });
      }
    } else if (!fittedRouteKeyRef.current && boundsPts.length === 1) {
      fittedRouteKeyRef.current = `${trip?.id ?? 'new'}:single:${boundsPts[0][0].toFixed(4)},${boundsPts[0][1].toFixed(4)}`;
      map.setView(boundsPts[0], 13, { animate: true });
    }
  }, [
    trip?.id,
    points,
    truckPoint,
    routes,
    activeRouteIdx,
    activePoint,
    showLabels,
    showExpenseAmounts,
    sourcePlace,
    destPlace,
    focusLocation,
    onSelectWaypoint,
  ]);

  const cycleLayer = () => {
    const idx = LAYER_CYCLE.indexOf(mapMode);
    setMapMode(LAYER_CYCLE[(idx + 1) % LAYER_CYCLE.length]);
  };

  const handleRecenter = () => {
    const map = mapRef.current;
    if (!map) return;
    fittedRouteKeyRef.current = '';
    const pts = points.map((p) => [p.lat, p.lng]);
    if (sourcePlace && isValidLatLng(sourcePlace.lat, sourcePlace.lng)) {
      pts.push([sourcePlace.lat, sourcePlace.lng]);
    }
    if (destPlace && isValidLatLng(destPlace.lat, destPlace.lng)) {
      pts.push([destPlace.lat, destPlace.lng]);
    }
    if (truckPoint) pts.push([truckPoint.lat, truckPoint.lng]);

    if (pts.length === 1) {
      map.setView(pts[0], 14, { animate: true });
    } else if (pts.length > 1) {
      map.fitBounds(pts, { padding: [48, 48], maxZoom: 15 });
    }
    setSelectedId(null);
  };

  const frameSurface = isNight
    ? 'relative rounded-3xl bg-[#0d1629]/90 border border-white/[0.12] text-slate-100 shadow-[0_24px_60px_-24px_rgba(2,6,23,0.9)] overflow-hidden'
    : 'relative rounded-3xl bg-white border border-slate-200/90 text-slate-900 shadow-[0_18px_45px_-22px_rgba(15,23,42,0.16)] overflow-hidden';

  const floatingCard = isNight
    ? 'bg-[#111c33]/95 border-white/15 text-slate-100 backdrop-blur-xl shadow-lg'
    : 'bg-white/95 border-slate-200/90 text-slate-900 backdrop-blur-xl shadow-[0_10px_28px_rgba(15,23,42,0.12)]';

  const searchInputClass = isNight
    ? 'w-full rounded-xl bg-slate-950/75 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-cyan-400/50'
    : 'w-full rounded-xl bg-white border border-slate-300 px-3 py-2 text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500/35';

  const activeRoute = routes[activeRouteIdx] || routes[0] || null;
  const distanceLabel = activeRoute?.distanceKm
    ? `${activeRoute.distanceKm} km`
    : trip?.distanceKm != null
    ? `${trip.distanceKm} km`
    : null;
  const etaLabel = activeRoute?.etaLabel || trip?.etaLabel || trip?.durationLabel || null;
  const expensePinsCount = points.filter((p) => p.kind === 'expense').length;
  const hazardPinsCount = points.filter((p) => p.kind === 'hazard').length;
  const pingPinsCount = points.filter((p) => p.kind === 'ping').length;
  const inspectPoint = hoveredPoint || activePoint;

  return (
    <div className={frameSurface}>
      <div
        className={`relative z-[700] p-3 border-b flex flex-col sm:flex-row items-stretch sm:items-center gap-2 ${
          isNight ? 'border-white/10 bg-[#0b1324]' : 'border-slate-200 bg-slate-50/80'
        }`}
      >
        <PlaceAutocompleteInput
          label="Source"
          placeholder="Search source factory / city..."
          value={sourceText}
          isNight={isNight}
          onChangeText={(txt) => {
            setSourceText(txt);
            onRouteChange?.({ origin: txt, destination: destText, sourcePlace, destPlace });
          }}
          onSelectPlace={(place) => {
            fittedRouteKeyRef.current = '';
            setSourcePlace(place);
            if (place?.name) setSourceText(place.name);
            onRouteChange?.({
              origin: place?.name || sourceText,
              destination: destText,
              sourcePlace: place,
              destPlace,
            });
          }}
          inputClass={searchInputClass}
          cardClass={floatingCard}
        />
        <PlaceAutocompleteInput
          label="Destination"
          placeholder="Search destination factory / city..."
          value={destText}
          isNight={isNight}
          onChangeText={(txt) => {
            setDestText(txt);
            onRouteChange?.({ origin: sourceText, destination: txt, sourcePlace, destPlace });
          }}
          onSelectPlace={(place) => {
            fittedRouteKeyRef.current = '';
            setDestPlace(place);
            if (place?.name) setDestText(place.name);
            onRouteChange?.({
              origin: sourceText,
              destination: place?.name || destText,
              sourcePlace,
              destPlace: place,
            });
          }}
          inputClass={searchInputClass}
          cardClass={floatingCard}
        />
      </div>

      {routes.length > 1 && (
        <div
          className={`px-3 py-2 border-b flex flex-wrap items-center gap-1.5 text-[11px] ${
            isNight ? 'border-white/10 bg-[#0e182d]' : 'border-slate-200/80 bg-slate-50'
          }`}
        >
          <span className="inline-flex items-center gap-1 font-bold opacity-75 mr-1">
            <Route className="h-3.5 w-3.5 text-blue-500" /> Routes:
          </span>
          {routes.map((rt, idx) => (
            <button
              key={rt.label || idx}
              type="button"
              onClick={() => setActiveRouteIdx(idx)}
              className={`px-2.5 py-1 rounded-lg font-bold transition border ${
                idx === activeRouteIdx
                  ? 'bg-blue-600 text-white border-blue-500'
                  : isNight
                  ? 'bg-white/5 text-slate-300 border-white/10 hover:bg-white/10'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              {rt.label || `Route ${idx + 1}`}
              {rt.distanceKm ? ` · ${rt.distanceKm} km` : ''}
              {rt.etaLabel ? ` (${rt.etaLabel})` : ''}
            </button>
          ))}
        </div>
      )}

      <div className="relative h-[460px] sm:h-[520px] w-full">
        <div ref={mapContainerRef} className="h-full w-full z-0" />

        <div className="absolute top-3.5 left-3.5 z-[500] flex flex-wrap items-center gap-2 max-w-[calc(100%-7rem)]">
          {(distanceLabel || etaLabel) && (
            <div
              className={`inline-flex items-center gap-2 rounded-2xl border px-3.5 py-2 text-xs font-bold ${floatingCard}`}
            >
              <Navigation className="h-3.5 w-3.5 text-blue-500 shrink-0" />
              {distanceLabel && <span>{distanceLabel}</span>}
              {distanceLabel && etaLabel && <span className="opacity-40">·</span>}
              {etaLabel && (
                <span className={isNight ? 'text-cyan-300' : 'text-blue-600'}>{etaLabel}</span>
              )}
            </div>
          )}

          {lastPushedBanner && (
            <div
              className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-[11px] font-semibold ${floatingCard}`}
            >
              <span className="h-2 w-2 rounded-full bg-emerald-500 animate-pulse shrink-0" />
              <span>
                🚚 Last pushed: {lastPushedBanner.latText}, {lastPushedBanner.lngText}
                {lastPushedBanner.time ? ` @ ${lastPushedBanner.time}` : ''}
              </span>
            </div>
          )}

          {unpinnedExpenses.length > 0 && (
            <button
              type="button"
              onClick={() => setShowUnpinned((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-2xl border px-3 py-2 text-[11px] font-bold transition ${floatingCard} hover:opacity-90`}
            >
              <Receipt className="h-3.5 w-3.5 text-amber-500" />
              Unpinned Expenses ({unpinnedExpenses.length})
            </button>
          )}
        </div>

        {showUnpinned && unpinnedExpenses.length > 0 && (
          <div
            className={`absolute top-16 left-3.5 z-[600] w-72 max-h-60 overflow-y-auto rounded-2xl border p-3 space-y-2 ${floatingCard}`}
          >
            <div className="flex items-center justify-between">
              <p className="text-[11px] font-extrabold uppercase tracking-wider text-amber-500">
                Trip Expenses Without GPS
              </p>
              <button type="button" onClick={() => setShowUnpinned(false)}>
                <X className="h-3.5 w-3.5 opacity-70 hover:opacity-100" />
              </button>
            </div>
            {unpinnedExpenses.map((exp) => (
              <button
                key={exp.id}
                type="button"
                onClick={() => {
                  onSelectWaypoint?.({ ...exp, kind: 'expense', symbol: '💳' });
                  setShowUnpinned(false);
                }}
                className="w-full text-left rounded-xl border border-white/10 px-2.5 py-2 text-[11px] hover:bg-amber-500/10 transition flex items-center justify-between gap-2"
              >
                <div className="min-w-0">
                  <p className="font-bold truncate">💳 {exp.label}</p>
                  <p className="opacity-70 truncate">
                    {exp.location || exp.time || 'No coordinates recorded'}
                  </p>
                </div>
                {exp.amount != null && (
                  <span className="font-mono font-extrabold shrink-0">
                    ₹{Number(exp.amount).toLocaleString('en-IN')}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}

        <div className="absolute top-3.5 right-3.5 z-[500] flex items-start gap-2">
          <div
            className={`hidden sm:block rounded-2xl border px-3 py-2 text-[11px] space-y-1 ${floatingCard}`}
          >
            <p className="text-[10px] font-extrabold uppercase tracking-wider opacity-70">
              Legend
            </p>
            <div className="flex items-center gap-1.5 font-semibold">
              <span>🚚</span> Live Truck
            </div>
            <div className="flex items-center gap-1.5 font-semibold">
              <span>💳</span> Past Expenses ({expensePinsCount})
            </div>
            <div className="flex items-center gap-1.5 font-semibold">
              <AlertTriangle className="h-3.5 w-3.5 text-rose-500" /> Alerts ({hazardPinsCount})
            </div>
            <div className="flex items-center gap-1.5 font-semibold">
              <MapPin className="h-3.5 w-3.5 text-blue-500" /> GPS Pings ({pingPinsCount})
            </div>
            <div className="flex items-center gap-1.5 font-semibold">
              <span className="h-1 w-3.5 bg-blue-600 inline-block rounded-full" /> Route
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              onClick={() => mapRef.current?.zoomIn()}
              className={`p-2 rounded-xl border transition ${floatingCard} hover:opacity-85`}
              title="Zoom in"
              aria-label="Zoom in map"
            >
              <ZoomIn className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => mapRef.current?.zoomOut()}
              className={`p-2 rounded-xl border transition ${floatingCard} hover:opacity-85`}
              title="Zoom out"
              aria-label="Zoom out map"
            >
              <ZoomOut className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={cycleLayer}
              className={`p-2 rounded-xl border transition ${floatingCard} hover:opacity-85 ${
                mapMode !== 'esriStreet' ? 'ring-2 ring-cyan-400' : ''
              }`}
              title={`Layer: ${TILE_LAYERS[mapMode]?.label || 'Road Map'}`}
              aria-label="Cycle map layer"
            >
              <Layers className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleRecenter}
              className={`p-2 rounded-xl border transition ${floatingCard} hover:opacity-85`}
              title="Recenter map"
              aria-label="Recenter map"
            >
              <LocateFixed className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={() => setShowExpenseAmounts((v) => !v)}
              className={`px-2 py-1.5 rounded-xl border text-[10px] font-extrabold transition ${floatingCard} hover:opacity-85 ${
                showExpenseAmounts ? 'ring-2 ring-amber-400' : ''
              }`}
              title="Toggle ₹ amounts on expense pins"
            >
              ₹
            </button>
            <button
              type="button"
              onClick={() => setShowLabels((v) => !v)}
              className={`px-2 py-1.5 rounded-xl border text-[10px] font-extrabold transition ${floatingCard} hover:opacity-85`}
              title="Toggle labels"
            >
              {showLabels ? 'LBL' : 'OFF'}
            </button>
          </div>
        </div>

        {tileBlocked && (
          <div className="pointer-events-none absolute top-16 left-1/2 -translate-x-1/2 z-[500]">
            <span className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold ${floatingCard}`}>
              Map tiles blocked by browser/CSP — showing GPS overlay &amp; route line.
            </span>
          </div>
        )}

        {!loading && !error && !truckPoint && points.length === 0 && !sourcePlace && !destPlace && (
          <div className="pointer-events-none absolute inset-0 z-[400] flex items-center justify-center px-6 text-center text-xs font-semibold">
            <span className={`rounded-xl border px-3.5 py-2 ${floatingCard}`}>
              Search source &amp; destination above or push a GPS ping to plot the route.
            </span>
          </div>
        )}

        {(inspectPoint || truckPoint) && (
          <div
            className={`absolute bottom-14 left-3.5 right-3.5 sm:left-auto sm:right-3.5 sm:bottom-11 z-[500] sm:w-72 rounded-2xl border p-3.5 space-y-1.5 ${floatingCard}`}
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="text-[10px] font-extrabold uppercase tracking-wider text-blue-600 dark:text-blue-400">
                  {inspectPoint
                    ? hoveredPoint
                      ? inspectPoint.kind === 'expense'
                        ? '💳 Past Expense Preview'
                        : inspectPoint.kind === 'hazard'
                        ? '⚠️ Road Alert Preview'
                        : '📍 GPS Ping Preview'
                      : inspectPoint.kind === 'expense'
                      ? '💳 Selected Expense'
                      : '📍 Selected Pin'
                    : '🚚 Live Location'}
                </p>
                <p className="text-xs font-extrabold truncate">
                  {inspectPoint
                    ? `${inspectPoint.symbol} ${inspectPoint.label}`
                    : `🚚 ${truckPoint.vehicleLabel}`}
                </p>
                <p className="text-[11px] font-mono opacity-85">
                  {inspectPoint
                    ? `${inspectPoint.lat.toFixed(4)}° N, ${inspectPoint.lng.toFixed(4)}° E`
                    : `${truckPoint.latText}° N, ${truckPoint.lngText}° E`}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setSelectedId(null);
                  setHoveredPoint(null);
                }}
                className="h-8 w-8 rounded-xl bg-blue-600/15 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0"
                title={inspectPoint ? 'Back to live truck' : 'Live truck'}
              >
                {inspectPoint ? <X className="h-4 w-4" /> : <Truck className="h-4 w-4" />}
              </button>
            </div>

            <div className="text-[11px] opacity-80 flex items-center justify-between gap-2 pt-0.5">
              <span className="font-bold">
                {inspectPoint?.amount != null
                  ? `₹${Number(inspectPoint.amount).toLocaleString('en-IN')}`
                  : truckPoint?.speedKmph != null
                  ? `${truckPoint.speedKmph} km/h`
                  : ''}
              </span>
              {(inspectPoint?.time || truckPoint?.timestamp) && (
                <span className="inline-flex items-center gap-1 font-mono shrink-0">
                  <Clock className="h-3 w-3" />
                  {inspectPoint?.time || truckPoint?.timestamp}
                </span>
              )}
            </div>
          </div>
        )}

        <div
          className={`absolute bottom-3.5 left-3.5 z-[500] inline-flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-semibold max-w-[calc(100%-2rem)] ${floatingCard}`}
        >
          <span className="h-2 w-2 rounded-full bg-emerald-500 shrink-0" />
          <span className="truncate">
            {error
              ? error
              : inspectPoint
              ? `${inspectPoint.symbol} ${inspectPoint.label}${
                  inspectPoint.amount != null ? ` · ₹${Number(inspectPoint.amount).toLocaleString('en-IN')}` : ''
                }`
              : truckPoint
              ? `🚚 Live GPS: ${truckPoint.latText}, ${truckPoint.lngText}`
              : 'Fleet Ledger Live Map'}
          </span>
        </div>
      </div>
    </div>
  );
}