import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import { formatCurrency, formatDateTime, getLocalDateKey } from '../data/initialData';

export default function StaffReconciliation() {
  const [dateFilter, setDateFilter] = useState(getLocalDateKey());
  const [showAllDates, setShowAllDates] = useState(false);
  const [staffSummary, setStaffSummary] = useState([]);
  const [shifts, setShifts] = useState([]);
  const [error, setError] = useState('');

  const loadReport = useCallback(async () => {
    setError('');
    try {
      const res = await api.getStaffReconciliation(showAllDates ? '' : dateFilter);
      setStaffSummary(res.staffSummary || []);
      setShifts(res.shifts || []);
    } catch (err) {
      setError(err.message || 'Could not load staff reconciliation report.');
    }
  }, [dateFilter, showAllDates]);

  useEffect(() => {
    loadReport();
  }, [loadReport]);

  return (
    <div className="space-y-6">
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Staff-Wise Sales &amp; Cash Reconciliation Report
          </h2>
          <p className="text-xs text-slate-500">
            Compare Cash vs. Online/UPI/Card collections against Opening and Closing cash drawers.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="date"
            value={dateFilter}
            onChange={(e) => {
              setDateFilter(e.target.value);
              setShowAllDates(false);
            }}
            className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <button
            type="button"
            onClick={() => {
              setDateFilter(getLocalDateKey());
              setShowAllDates(false);
            }}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setShowAllDates((v) => !v)}
            className={`rounded-xl px-3 py-1.5 text-xs font-semibold ${
              showAllDates
                ? 'bg-slate-900 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {showAllDates ? 'All Dates' : 'Show All Dates'}
          </button>
        </div>
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {/* Staff Summary Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Staff Performance &amp; Drawer Reconciliation
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Staff Member</th>
                <th className="px-5 py-3 text-center">Bills</th>
                <th className="px-5 py-3 text-right">Cash Collected</th>
                <th className="px-5 py-3 text-right">Online / UPI / Card</th>
                <th className="px-5 py-3 text-right">Opening Cash</th>
                <th className="px-5 py-3 text-right">Expected Cash</th>
                <th className="px-5 py-3 text-right">Closing Cash</th>
                <th className="px-5 py-3 text-right">Shortage / Excess</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staffSummary.map((row) => (
                <tr key={row.staffId} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-900">
                      {row.staffName}{' '}
                      <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium uppercase text-slate-600">
                        {row.role}
                      </span>
                    </p>
                    <p className="font-mono text-xs text-slate-500">{row.staffEmail}</p>
                  </td>
                  <td className="px-5 py-3.5 text-center font-semibold text-slate-900">
                    {row.billsCount}
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium text-emerald-700">
                    {formatCurrency(row.cashCollected)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-medium text-indigo-700">
                    {formatCurrency(row.onlineCollected)}
                  </td>
                  <td className="px-5 py-3.5 text-right text-slate-600">
                    {formatCurrency(row.openingCash)}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                    {formatCurrency(row.expectedCash)}
                  </td>
                  <td className="px-5 py-3.5 text-right text-slate-900">
                    {row.closingCash !== null ? formatCurrency(row.closingCash) : 'Open / —'}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {row.variance === null ? (
                      <span className="text-xs text-slate-400">Pending close</span>
                    ) : row.variance === 0 ? (
                      <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                        Balanced (₹0.00)
                      </span>
                    ) : row.variance > 0 ? (
                      <span className="rounded-full bg-indigo-100 px-2.5 py-0.5 text-xs font-semibold text-indigo-700">
                        +{formatCurrency(row.variance)} Excess
                      </span>
                    ) : (
                      <span className="rounded-full bg-rose-100 px-2.5 py-0.5 text-xs font-semibold text-rose-700">
                        {formatCurrency(row.variance)} Shortage
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Individual Shifts Log */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-sm font-semibold text-slate-900">
            Shift Drawer Sessions ({shifts.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Staff</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Opened</th>
                <th className="px-5 py-3">Closed</th>
                <th className="px-5 py-3 text-right">Opening</th>
                <th className="px-5 py-3 text-right">Cash Sales</th>
                <th className="px-5 py-3 text-right">Closing</th>
                <th className="px-5 py-3 text-right">Variance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {shifts.map((s) => (
                <tr key={s.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3 font-medium text-slate-900">{s.userName}</td>
                  <td className="px-5 py-3">
                    <span
                      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                        s.status === 'open'
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {s.status}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-xs text-slate-600">{formatDateTime(s.openedAt)}</td>
                  <td className="px-5 py-3 text-xs text-slate-600">
                    {s.closedAt ? formatDateTime(s.closedAt) : '—'}
                  </td>
                  <td className="px-5 py-3 text-right">{formatCurrency(s.openingCash)}</td>
                  <td className="px-5 py-3 text-right font-medium text-emerald-700">
                    {formatCurrency(s.cashCollected)}
                  </td>
                  <td className="px-5 py-3 text-right">
                    {s.closingCash !== null ? formatCurrency(s.closingCash) : '—'}
                  </td>
                  <td className="px-5 py-3 text-right font-semibold">
                    {s.variance === null
                      ? '—'
                      : s.variance === 0
                      ? '₹0.00'
                      : formatCurrency(s.variance)}
                  </td>
                </tr>
              ))}
              {shifts.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-8 text-center text-sm text-slate-500">
                    No shift drawer sessions recorded for this period.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
