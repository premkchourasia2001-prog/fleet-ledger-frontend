import React, { useEffect, useState, useMemo, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  ZoomIn,
  ZoomOut,
  RotateCw,
  FileText,
  ExternalLink,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  IndianRupee,
  Gauge,
  Calendar,
  MapPin,
  RefreshCw,
} from 'lucide-react';
import { fetchMediaBlob, ownerApi, resolveApiUrl } from '../../api/client';
import { useAuth } from '../../context/useAuth';
import { useTheme } from '../../context/ThemeContext';

const formatInr = (val) =>
  `₹${new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(Number(val) || 0)}`;

function isPdfSource(url = '') {
  const clean = String(url).split('?')[0].toLowerCase();
  return clean.endsWith('.pdf') || url.startsWith('data:application/pdf');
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

function formatTimestamp(expense) {
  if (expense?.timestampLabel) return expense.timestampLabel;
  const raw =
    expense?.timestamp ||
    expense?.createdAt ||
    expense?.recordedAt ||
    expense?.loggedAt;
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

export default function ReceiptModal({
  open = true,
  expense,
  receipt,
  isNight: propIsNight,
  onClose,
  onApprove,
  onReject,
  onFlag,
  onMutated,
  busy: externalBusy = false,
}) {
  const { isNight: ctxIsNight } = useSafeTheme();
  const { showToast } = useAuth();
  const isNight = typeof propIsNight === 'boolean' ? propIsNight : ctxIsNight;

  const target = expense || receipt || null;
  const isOpen = Boolean(open && target);

  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [flagReason, setFlagReason] = useState('');
  const [showFlagInput, setShowFlagInput] = useState(false);
  const [internalBusy, setInternalBusy] = useState(false);

  const [mediaSrc, setMediaSrc] = useState('');
  const [loadingMedia, setLoadingMedia] = useState(false);
  const [mediaError, setMediaError] = useState('');

  const notify = useCallback(
    (msg, type = 'info') => {
      if (typeof showToast === 'function') showToast(msg, type);
    },
    [showToast]
  );

  const rawReceiptUrl = useMemo(() => {
    if (!target) return '';
    return (
      target.receiptUrl ||
      target.receiptImageUrl ||
      target.ocrReceiptUrl ||
      target.documentUrl ||
      target.attachmentUrl ||
      target.imageUrl ||
      target.raw?.receiptImageUrl ||
      target.raw?.receiptUrl ||
      target.raw?.imageUrl ||
      ''
    );
  }, [target]);

  const busy = externalBusy || internalBusy;

  useEffect(() => {
    if (!isOpen) return undefined;
    setZoom(1);
    setRotation(0);
    setFlagReason('');
    setShowFlagInput(false);

    const onKeyDown = (e) => {
      if (e.key === 'Escape' && !busy) {
        onClose?.();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, target, busy, onClose]);

  useEffect(() => {
    if (!isOpen) return undefined;
    let active = true;
    let objectUrl = '';

    setMediaSrc('');
    setMediaError('');

    if (!rawReceiptUrl) return undefined;

    if (rawReceiptUrl.startsWith('data:') || rawReceiptUrl.startsWith('blob:')) {
      setMediaSrc(rawReceiptUrl);
      return undefined;
    }

    setLoadingMedia(true);
    const controller = new AbortController();

    fetchMediaBlob(rawReceiptUrl, { signal: controller.signal, timeoutMs: 25000 })
      .then((blob) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(blob);
        setMediaSrc(objectUrl);
      })
      .catch(() => {
        if (!active) return;
        setMediaSrc(resolveApiUrl(rawReceiptUrl));
      })
      .finally(() => {
        if (active) setLoadingMedia(false);
      });

    return () => {
      active = false;
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [isOpen, rawReceiptUrl]);

  if (!isOpen || typeof document === 'undefined') return null;

  const expenseId = target.expenseId ?? target.raw?.expenseId ?? target.id ?? null;
  const tripId = target.tripId ?? target.raw?.tripId ?? null;
  const isPdf = isPdfSource(rawReceiptUrl);
  const statusUpper = String(target.verificationStatus || target.status || 'PENDING').toUpperCase();
  const isFlagged = Boolean(
    target.flagged || target.flaggedForReview || statusUpper === 'FLAGGED'
  );
  const isApproved = statusUpper === 'APPROVED' || statusUpper === 'CONFIRMED';
  const isRejected = statusUpper === 'REJECTED';

  const rawConfidence = target.ocrConfidence ?? target.raw?.ocrConfidence ?? null;
  const ocrConfidence =
    rawConfidence != null && Number.isFinite(Number(rawConfidence))
      ? `${Math.round(Number(rawConfidence) * (Number(rawConfidence) <= 1 ? 100 : 1))}%`
      : null;

  const handleApprove = async () => {
    setInternalBusy(true);
    try {
      if (onApprove) {
        await onApprove(target);
      } else if (expenseId != null) {
        await ownerApi.reviewExpense(expenseId, {
          decision: 'APPROVE',
          status: 'APPROVED',
        });
        notify('Expense approved', 'success');
        onMutated?.();
        onClose?.();
      }
    } catch (err) {
      notify(err?.message || 'Failed to approve expense', 'error');
    } finally {
      setInternalBusy(false);
    }
  };

  const handleReject = async () => {
    setInternalBusy(true);
    try {
      if (onReject) {
        await onReject(target);
      } else if (expenseId != null) {
        await ownerApi.reviewExpense(expenseId, {
          decision: 'REJECT',
          status: 'REJECTED',
          reason: 'Rejected by owner',
        });
        notify('Expense rejected', 'info');
        onMutated?.();
        onClose?.();
      }
    } catch (err) {
      notify(err?.message || 'Failed to reject expense', 'error');
    } finally {
      setInternalBusy(false);
    }
  };

  const handleFlagSubmit = async (e) => {
    e.preventDefault();
    const reason = flagReason.trim() || 'Flagged for manual review';
    setInternalBusy(true);
    try {
      if (onFlag) {
        await onFlag(target, reason);
      } else if (tripId != null && expenseId != null && typeof ownerApi.flagTripEvent === 'function') {
        await ownerApi.flagTripEvent(tripId, expenseId, {
          flagged: true,
          reason,
        });
        notify('Expense flagged for audit', 'info');
        onMutated?.();
      }
      setShowFlagInput(false);
      setFlagReason('');
    } catch (err) {
      notify(err?.message || 'Failed to flag expense', 'error');
    } finally {
      setInternalBusy(false);
    }
  };

  const panelSurface = isNight
    ? 'bg-[#0e172a]/95 border-white/15 text-slate-100 shadow-[0_28px_80px_-20px_rgba(2,6,23,0.9)]'
    : 'bg-white border-slate-200 text-slate-900 shadow-2xl';

  const subSurface = isNight
    ? 'bg-slate-950/60 border-white/10 text-slate-200'
    : 'bg-slate-50 border-slate-200 text-slate-800';

  const muted = isNight ? 'text-slate-400' : 'text-slate-500';
  const canFlag = Boolean(onFlag || (tripId != null && expenseId != null && typeof ownerApi.flagTripEvent === 'function'));

  return createPortal(
    <div
      className="fixed inset-0 z-[10000] bg-slate-950/75 backdrop-blur-md flex items-end sm:items-center justify-center p-0 sm:p-5"
      onClick={() => !busy && onClose?.()}
      role="dialog"
      aria-modal="true"
      aria-label="Expense Receipt Viewer"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full max-w-5xl max-h-[94vh] sm:max-h-[92vh] rounded-t-3xl sm:rounded-3xl border overflow-hidden flex flex-col ${panelSurface}`}
      >
        {/* Header */}
        <div
          className={`px-4 sm:px-5 py-4 border-b flex flex-wrap items-center justify-between gap-3 ${
            isNight ? 'border-white/10' : 'border-slate-200'
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-xs font-bold px-2 py-0.5 rounded-md bg-blue-600/15 text-blue-500 dark:text-blue-300 border border-blue-500/30">
                {target.type || target.category || 'EXPENSE'}
              </span>
              {isFlagged && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30">
                  <AlertTriangle className="h-3 w-3" />
                  FLAGGED
                </span>
              )}
              {isApproved && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30">
                  <CheckCircle2 className="h-3 w-3" />
                  APPROVED
                </span>
              )}
              {isRejected && (
                <span className="inline-flex items-center gap-1 text-[11px] font-bold px-2 py-0.5 rounded-full bg-rose-500/15 text-rose-500 border border-rose-500/30">
                  <XCircle className="h-3 w-3" />
                  REJECTED
                </span>
              )}
            </div>
            <h3 className="text-base sm:text-lg font-extrabold truncate mt-1">
              {target.details || target.description || target.merchant || `Receipt #${expenseId ?? ''}`}
            </h3>
          </div>

          <div className="flex items-center gap-1.5">
            {!isPdf && mediaSrc && (
              <>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className={`p-2 rounded-xl border transition ${subSurface} hover:opacity-80`}
                  title="Zoom out"
                >
                  <ZoomOut className="h-4 w-4" />
                </button>
                <span className={`text-xs font-mono px-1.5 ${muted}`}>
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className={`p-2 rounded-xl border transition ${subSurface} hover:opacity-80`}
                  title="Zoom in"
                >
                  <ZoomIn className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className={`p-2 rounded-xl border transition ${subSurface} hover:opacity-80`}
                  title="Rotate 90°"
                >
                  <RotateCw className="h-4 w-4" />
                </button>
              </>
            )}
            {mediaSrc && (
              <a
                href={mediaSrc}
                target="_blank"
                rel="noreferrer"
                className={`p-2 rounded-xl border transition ${subSurface} hover:opacity-80`}
                title="Open in new tab"
              >
                <ExternalLink className="h-4 w-4" />
              </a>
            )}
            <button
              type="button"
              disabled={busy}
              onClick={() => onClose?.()}
              className={`p-2 rounded-xl border transition ${subSurface} hover:opacity-80 disabled:opacity-50`}
              aria-label="Close modal"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 min-h-0 overflow-y-auto lg:overflow-hidden">
          <div
            className={`lg:col-span-8 p-4 flex items-center justify-center overflow-auto ${
              isNight ? 'bg-slate-950/70' : 'bg-slate-100'
            }`}
          >
            {loadingMedia ? (
              <div className={`inline-flex items-center gap-2 text-xs font-semibold ${muted}`}>
                <RefreshCw className="h-4 w-4 animate-spin" /> Loading receipt...
              </div>
            ) : !mediaSrc ? (
              <div className={`text-center py-16 space-y-2 ${muted}`}>
                <FileText className="h-10 w-10 mx-auto opacity-50" />
                <p className="text-sm font-semibold">No receipt file attached</p>
                <p className="text-xs">Expense and OCR metadata are still available on the right.</p>
              </div>
            ) : isPdf ? (
              <iframe
                src={mediaSrc}
                title="Expense Receipt PDF"
                className="w-full h-[60vh] lg:h-[65vh] rounded-2xl border border-slate-500/20 bg-white"
              />
            ) : (
              <img
                src={mediaSrc}
                alt="Expense receipt"
                onError={() => setMediaError('Failed to render receipt image.')}
                style={{
                  transform: `scale(${zoom}) rotate(${rotation}deg)`,
                  transformOrigin: 'center center',
                }}
                className="max-h-[60vh] lg:max-h-[65vh] max-w-full rounded-2xl object-contain transition-transform duration-200 shadow-lg"
              />
            )}
            {mediaError && (
              <p className="text-xs text-rose-500 font-semibold mt-2">{mediaError}</p>
            )}
          </div>

          <div
            className={`lg:col-span-4 p-5 border-t lg:border-t-0 lg:border-l overflow-y-auto space-y-4 ${
              isNight ? 'border-white/10' : 'border-slate-200'
            }`}
          >
            <div className={`rounded-2xl border p-4 space-y-3 ${subSurface}`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-semibold inline-flex items-center gap-1.5 ${muted}`}>
                  <IndianRupee className="h-3.5 w-3.5" /> Amount
                </span>
                <span className="text-lg font-extrabold text-emerald-500">
                  {formatInr(target.amountInr ?? target.amount ?? target.ocrAmountSnapshot)}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className={`inline-flex items-center gap-1.5 ${muted}`}>
                  <Gauge className="h-3.5 w-3.5" /> Odometer
                </span>
                <span className="font-mono font-semibold">
                  {target.odometerKm != null ? `${target.odometerKm} km` : '—'}
                </span>
              </div>

              <div className="flex items-center justify-between text-xs">
                <span className={`inline-flex items-center gap-1.5 ${muted}`}>
                  <Calendar className="h-3.5 w-3.5" /> Timestamp
                </span>
                <span className="font-semibold text-right">
                  {formatTimestamp(target)}
                </span>
              </div>

              {target.location && (
                <div className="flex items-center justify-between text-xs">
                  <span className={`inline-flex items-center gap-1.5 ${muted}`}>
                    <MapPin className="h-3.5 w-3.5" /> Location
                  </span>
                  <span className="font-semibold text-right max-w-[180px] truncate">
                    {target.location}
                  </span>
                </div>
              )}

              {ocrConfidence && (
                <div className="flex items-center justify-between text-xs">
                  <span className={muted}>OCR Confidence</span>
                  <span className="font-mono font-semibold text-cyan-500">{ocrConfidence}</span>
                </div>
              )}
            </div>

            {target.flagReason && (
              <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 p-3.5 text-xs text-rose-500 dark:text-rose-300">
                <p className="font-bold uppercase tracking-wide text-[10px] mb-1">Flag Note</p>
                <p>{target.flagReason}</p>
              </div>
            )}

            {showFlagInput && (
              <form onSubmit={handleFlagSubmit} className={`rounded-2xl border p-3.5 space-y-2.5 ${subSurface}`}>
                <label className={`block text-[11px] font-semibold uppercase ${muted}`}>
                  Flag Reason [!]
                </label>
                <input
                  type="text"
                  value={flagReason}
                  onChange={(e) => setFlagReason(e.target.value)}
                  placeholder="e.g. Fuel drop mismatch or blurred bill"
                  className={`w-full rounded-xl border px-3 py-2 text-xs focus:outline-none focus:ring-2 focus:ring-rose-500/40 ${
                    isNight
                      ? 'bg-slate-900 border-white/15 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowFlagInput(false)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border ${subSurface}`}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={busy}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white disabled:opacity-50"
                  >
                    {busy ? 'Flagging...' : 'Confirm Flag'}
                  </button>
                </div>
              </form>
            )}

            <div className="space-y-2 pt-1">
              {(onApprove || expenseId != null) && !isApproved && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleApprove}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white py-2.5 text-xs font-bold transition disabled:opacity-50"
                >
                  <CheckCircle2 className="h-4 w-4" />
                  Approve Expense
                </button>
              )}

              {(onReject || expenseId != null) && !isRejected && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleReject}
                  className={`w-full inline-flex items-center justify-center gap-2 rounded-xl border py-2.5 text-xs font-bold transition disabled:opacity-50 ${subSurface} hover:opacity-85`}
                >
                  <XCircle className="h-4 w-4 text-rose-500" />
                  Reject Expense
                </button>
              )}

              {canFlag && !showFlagInput && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => setShowFlagInput(true)}
                  className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 text-rose-600 dark:text-rose-300 border border-rose-500/30 py-2.5 text-xs font-bold transition disabled:opacity-50"
                >
                  <AlertTriangle className="h-4 w-4" />
                  Flag Anomaly [!]
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
}