import { useState } from 'react';
import { formatCurrency, formatDateTime, roundCurrency } from '../data/initialData';

export default function ShiftModal({
  mode, // 'open' | 'summary'
  shift,
  staffName,
  onOpenShift,
  onCloseShift,
  onCloseModal,
  onSignOut,
}) {
  const [openingCash, setOpeningCash] = useState('0');
  const [closingCash, setClosingCash] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  if (mode === 'open') {
    async function handleOpen(event) {
      event.preventDefault();
      setError('');
      const numeric = roundCurrency(openingCash);
      if (!Number.isFinite(numeric) || numeric < 0) {
        setError('Please enter a valid opening cash amount (0 or more).');
        return;
      }
      setSubmitting(true);
      try {
        await onOpenShift(numeric);
      } catch (err) {
        setError(err.message || 'Could not start shift.');
      } finally {
        setSubmitting(false);
      }
    }

    return (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/70 p-4 backdrop-blur-xs">
        <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
          <div className="flex items-center justify-between border-b border-slate-200 pb-3">
            <div>
              <h2 className="text-lg font-bold text-slate-900">Start Shift</h2>
              <p className="text-xs text-slate-500">Cashier: {staffName}</p>
            </div>
            <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
              Counter Setup
            </span>
          </div>

          <p className="mt-4 text-sm text-slate-600">
            Enter the <strong>Opening Cash in Drawer</strong> before unlocking the POS billing terminal.
          </p>

          {error && (
            <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
              {error}
            </div>
          )}

          <form onSubmit={handleOpen} className="mt-4 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">
                Opening Cash in Drawer (₹)
              </label>
              <input
                type="number"
                min="0"
                step="0.01"
                value={openingCash}
                onChange={(e) => setOpeningCash(e.target.value)}
                required
                autoFocus
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onSignOut}
                className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-600 hover:bg-slate-50"
              >
                Sign Out
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {submitting ? 'Opening Drawer...' : 'Start Shift & Unlock POS'}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  if (mode !== 'summary' || !shift) return null;

  const numericClosing = closingCash === '' ? null : roundCurrency(closingCash);
  const variance =
    numericClosing !== null ? roundCurrency(numericClosing - shift.expectedCash) : null;

  async function handleClose(event) {
    event.preventDefault();
    setError('');
    if (numericClosing === null || !Number.isFinite(numericClosing) || numericClosing < 0) {
      setError('Enter the closing cash counted in the drawer.');
      return;
    }
    setSubmitting(true);
    try {
      await onCloseShift(shift.id, numericClosing);
    } catch (err) {
      setError(err.message || 'Could not close shift.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-200 pb-3">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              My Shift Summary &amp; Close Register
            </h2>
            <p className="text-xs text-slate-500">
              {shift.userName} • Opened {formatDateTime(shift.openedAt)}
            </p>
          </div>
          <button
            type="button"
            onClick={onCloseModal}
            className="text-sm font-medium text-slate-500 hover:text-slate-700"
          >
            Close
          </button>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Bills Generated
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900">{shift.billsCount}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Opening Cash
            </p>
            <p className="mt-1 text-xl font-bold text-slate-900">
              {formatCurrency(shift.openingCash)}
            </p>
          </div>
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700">
              Cash Collected
            </p>
            <p className="mt-1 text-xl font-bold text-emerald-900">
              {formatCurrency(shift.cashCollected)}
            </p>
          </div>
          <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3.5">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-indigo-700">
              Online / UPI / Card
            </p>
            <p className="mt-1 text-xl font-bold text-indigo-900">
              {formatCurrency(shift.onlineCollected)}
            </p>
          </div>
        </div>

        <div className="mt-4 flex items-center justify-between rounded-xl border border-slate-200 bg-slate-900 px-4 py-3 text-white">
          <span className="text-xs font-medium text-slate-300">
            Expected Cash in Drawer (Opening + Cash Sales)
          </span>
          <span className="text-lg font-bold">{formatCurrency(shift.expectedCash)}</span>
        </div>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleClose} className="mt-4 space-y-3">
          <div>
            <label className="block text-xs font-medium text-slate-700">
              Closing Cash in Drawer (₹)
            </label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={closingCash}
              onChange={(e) => setClosingCash(e.target.value)}
              placeholder={shift.expectedCash.toFixed(2)}
              required
              className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>

          {variance !== null && (
            <div className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2 text-xs font-medium">
              <span className="text-slate-600">Cash Variance (Closing − Expected)</span>
              <span
                className={
                  variance === 0
                    ? 'font-bold text-emerald-700'
                    : variance > 0
                    ? 'font-bold text-indigo-700'
                    : 'font-bold text-rose-700'
                }
              >
                {variance > 0 ? `+${formatCurrency(variance)} Excess` : variance < 0 ? `${formatCurrency(variance)} Shortage` : '₹0.00 Balanced'}
              </span>
            </div>
          )}

          <div className="flex gap-3 pt-1">
            <button
              type="button"
              onClick={onCloseModal}
              className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
            >
              Back to POS
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="flex-1 rounded-xl bg-rose-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-rose-700 disabled:opacity-50"
            >
              {submitting ? 'Closing Register...' : 'End Shift & Close Register'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
