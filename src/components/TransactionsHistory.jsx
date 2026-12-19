import { useMemo, useState } from 'react';
import { formatCurrency, formatDateTime } from '../data/initialData';

const STATUS_BADGE = {
  Pending: 'bg-amber-100 text-amber-800',
  Successful: 'bg-emerald-100 text-emerald-700',
  Failed: 'bg-rose-100 text-rose-700',
  Declined: 'bg-rose-100 text-rose-700',
  Cancelled: 'bg-slate-200 text-slate-700',
};

export default function TransactionsHistory({
  transactions,
  isAdmin,
  onRefreshStatus,
}) {
  const [methodFilter, setMethodFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return transactions.filter((txn) => {
      const matchesMethod = methodFilter === 'All' || txn.method === methodFilter;
      const matchesStatus = statusFilter === 'All' || txn.status === statusFilter;
      const matchesQuery =
        !q ||
        txn.id.toLowerCase().includes(q) ||
        txn.orderReference.toLowerCase().includes(q) ||
        (txn.paymentReference || '').toLowerCase().includes(q);
      return matchesMethod && matchesStatus && matchesQuery;
    });
  }, [transactions, methodFilter, statusFilter, search]);

  return (
    <div className="space-y-6">
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {isAdmin ? 'Payment Transactions Ledger' : 'My Payment Transactions'}
            </h2>
            <p className="text-xs text-slate-500">
              Complete payment log of Cash, UPI, and Card bills with reference numbers.
            </p>
          </div>
          <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700">
            {filtered.length} records
          </span>
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search TXN ID, invoice, or payment ref..."
            className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          />
          <select
            value={methodFilter}
            onChange={(e) => setMethodFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            <option value="All">All Methods</option>
            <option value="Cash">Cash</option>
            <option value="UPI">UPI</option>
            <option value="Card">Card</option>
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
          >
            <option value="All">All Statuses</option>
            <option value="Successful">Successful</option>
            <option value="Pending">Pending</option>
            <option value="Failed">Failed</option>
            <option value="Declined">Declined</option>
            <option value="Cancelled">Cancelled</option>
          </select>
        </div>
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Transaction ID</th>
                <th className="px-5 py-3">Order / Invoice</th>
                <th className="px-5 py-3">Method</th>
                <th className="px-5 py-3">Payment Ref</th>
                <th className="px-5 py-3">Verified Via</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Amount</th>
                <th className="px-5 py-3">Date</th>
                <th className="px-5 py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filtered.map((txn) => (
                <tr key={txn.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                    {txn.id}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-700">
                    {txn.orderReference}
                  </td>
                  <td className="px-5 py-3.5 font-medium text-slate-900">
                    {txn.method}
                    {txn.cardLast4 && (
                      <span className="ml-1.5 text-xs text-slate-500">
                        ({txn.cardBrand} ••{txn.cardLast4})
                      </span>
                    )}
                  </td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-600">
                    {txn.paymentReference || '—'}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    {txn.verifiedVia || '—'}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        STATUS_BADGE[txn.status] || 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {txn.status}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                    {formatCurrency(txn.amount)}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {formatDateTime(txn.createdAt)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    {txn.status === 'Pending' ? (
                      <button
                        type="button"
                        onClick={() => onRefreshStatus(txn.id)}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Sync Status
                      </button>
                    ) : (
                      <span className="text-xs text-slate-400">Finalized</span>
                    )}
                  </td>
                </tr>
              ))}

              {filtered.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-sm text-slate-500">
                    No payment transactions match your filters.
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
