import { useState } from 'react';
import { api } from '../api/client';

export default function AdminPinModal({
  isOpen,
  discountLabel,
  onVerified,
  onCancel,
}) {
  const [pin, setPin] = useState('');
  const [verifying, setVerifying] = useState(false);
  const [error, setError] = useState('');

  if (!isOpen) return null;

  async function handleSubmit(event) {
    event.preventDefault();
    setError('');
    setVerifying(true);
    try {
      await api.verifyAdminPin(pin.trim());
      const verifiedPin = pin.trim();
      setPin('');
      onVerified(verifiedPin);
    } catch (err) {
      setError(err.message || 'Invalid Admin Security PIN.');
    } finally {
      setVerifying(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-2xl">
        <h2 className="text-base font-bold text-slate-900">Admin Security PIN Required</h2>
        <p className="mt-1 text-xs text-slate-500">
          Discounts over 10% ({discountLabel}) require manager authorization. Enter the Admin Security PIN to proceed.
        </p>

        {error && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs font-medium text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <input
            type="password"
            value={pin}
            onChange={(e) => setPin(e.target.value)}
            placeholder="Enter Admin Security PIN"
            required
            autoFocus
            className="w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-center text-base font-semibold tracking-widest focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />

          <div className="flex gap-2.5">
            <button
              type="button"
              onClick={() => {
                setPin('');
                setError('');
                onCancel();
              }}
              className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={verifying}
              className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {verifying ? 'Verifying...' : 'Authorize Discount'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
