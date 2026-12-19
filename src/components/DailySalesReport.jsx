import { useMemo, useState } from 'react';
import {
  formatCurrency,
  formatDateTime,
  formatIndianPhone,
  getLocalDateKey,
} from '../data/initialData';
import { exportSalesToCsv } from '../utils/csvExport';

export default function DailySalesReport({
  sales,
  onViewReceipt,
  onVoidSale,
  onReturnSale,
}) {
  const [selectedDate, setSelectedDate] = useState(getLocalDateKey());
  const [showAllDates, setShowAllDates] = useState(false);
  const [staffFilter, setStaffFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [search, setSearch] = useState('');
  const [returnTarget, setReturnTarget] = useState(null);
  const [returnQuantities, setReturnQuantities] = useState({});

  const staffNames = useMemo(() => {
    const names = Array.from(
      new Set(sales.map((s) => s.staffName).filter(Boolean))
    ).sort();
    return ['All', ...names];
  }, [sales]);

  const dailyCompletedSales = useMemo(() => {
    return sales.filter(
      (sale) =>
        sale.status !== 'Voided' &&
        getLocalDateKey(sale.createdAt) === selectedDate
    );
  }, [sales, selectedDate]);

  const dailySummary = useMemo(() => {
    let totalSales = 0;
    let totalTax = 0;
    let totalDiscount = 0;
    let itemsSold = 0;
    let totalCost = 0;
    const byPayment = { Cash: 0, UPI: 0, Card: 0 };
    const productStats = {};

    for (const sale of dailyCompletedSales) {
      const effectiveTotal = Math.max(0, sale.total - (sale.returnedAmount || 0));
      const ratio = sale.total > 0 ? effectiveTotal / sale.total : 1;
      totalSales += effectiveTotal;
      totalTax += (sale.taxAmount || 0) * ratio;
      totalDiscount += (sale.discountAmount || 0) * ratio;
      const methodKey =
        sale.paymentMethod === 'UPI / Digital' ? 'UPI' : sale.paymentMethod;
      byPayment[methodKey] = (byPayment[methodKey] || 0) + effectiveTotal;

      for (const item of sale.items) {
        const netQty = Math.max(0, item.quantity - (item.returnedQuantity || 0));
        itemsSold += netQty;
        totalCost += (item.costPrice || 0) * netQty;
        if (!productStats[item.productId]) {
          productStats[item.productId] = {
            name: item.name,
            sku: item.sku,
            qty: 0,
            revenue: 0,
          };
        }
        productStats[item.productId].qty += netQty;
        productStats[item.productId].revenue += item.unitPrice * netQty;
      }
    }

    const netSalesBeforeTax = totalSales - totalTax;
    const estimatedProfit = netSalesBeforeTax - totalCost;
    const topProducts = Object.values(productStats)
      .sort((a, b) => b.revenue - a.revenue)
      .slice(0, 5);

    return {
      totalSales,
      transactionsCount: dailyCompletedSales.length,
      itemsSold,
      totalTax,
      totalDiscount,
      estimatedProfit,
      byPayment,
      topProducts,
    };
  }, [dailyCompletedSales]);

  const visibleSales = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sales.filter((sale) => {
      const matchesDate =
        showAllDates || getLocalDateKey(sale.createdAt) === selectedDate;
      const matchesStaff =
        staffFilter === 'All' || sale.staffName === staffFilter;
      const matchesStatus =
        statusFilter === 'All' || (sale.status || 'Completed') === statusFilter;
      const matchesQuery =
        !q ||
        sale.invoiceNumber.toLowerCase().includes(q) ||
        sale.customerName.toLowerCase().includes(q) ||
        (sale.customerPhone || '').toLowerCase().includes(q) ||
        (sale.staffName || '').toLowerCase().includes(q) ||
        sale.paymentMethod.toLowerCase().includes(q);
      return matchesDate && matchesStaff && matchesStatus && matchesQuery;
    });
  }, [sales, selectedDate, showAllDates, staffFilter, statusFilter, search]);

  function openReturnModal(sale) {
    const initial = {};
    for (const item of sale.items || []) {
      const remaining = Math.max(0, item.quantity - (item.returnedQuantity || 0));
      initial[item.productId] = remaining > 0 ? 1 : 0;
    }
    setReturnQuantities(initial);
    setReturnTarget(sale);
  }

  async function handleConfirmReturn(event) {
    event.preventDefault();
    if (!returnTarget || !onReturnSale) return;
    const returnItems = Object.entries(returnQuantities)
      .filter(([, qty]) => Number(qty) > 0)
      .map(([productId, quantity]) => ({ productId, quantity: Number(quantity) }));
    if (returnItems.length === 0) return;
    await onReturnSale(returnTarget.id, returnItems);
    setReturnTarget(null);
  }

  return (
    <div className="space-y-6">
      {/* Date Filter Header */}
      <section className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Daily Sales Summary
          </h2>
          <p className="text-xs text-slate-500">
            Track total sales of a day, payment breakdown, top-selling items, and bills.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="flex items-center gap-2">
            <label className="text-xs font-medium text-slate-600">Date:</label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => {
                setSelectedDate(e.target.value);
                setShowAllDates(false);
              }}
              className="rounded-xl border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => {
              setSelectedDate(getLocalDateKey());
              setShowAllDates(false);
            }}
            className="rounded-xl border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            Today
          </button>
          <button
            type="button"
            onClick={() => setShowAllDates((prev) => !prev)}
            className={`rounded-xl px-3 py-1.5 text-xs font-medium transition ${
              showAllDates
                ? 'bg-slate-900 text-white'
                : 'border border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
            }`}
          >
            {showAllDates ? 'Showing All Dates' : 'Show All History'}
          </button>
          <button
            type="button"
            disabled={visibleSales.length === 0}
            onClick={() =>
              exportSalesToCsv(
                visibleSales,
                showAllDates ? getLocalDateKey() : selectedDate
              )
            }
            className="rounded-xl border border-emerald-600 bg-emerald-50 px-3.5 py-1.5 text-xs font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400"
          >
            Export to Excel (CSV)
          </button>
        </div>
      </section>

      {/* Daily KPIs */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Sales ({selectedDate})
          </p>
          <p className="mt-2 text-2xl font-bold text-indigo-600">
            {formatCurrency(dailySummary.totalSales)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Tax: {formatCurrency(dailySummary.totalTax)} • Discount:{' '}
            {formatCurrency(dailySummary.totalDiscount)}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Completed Bills
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {dailySummary.transactionsCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            Avg ticket:{' '}
            {formatCurrency(
              dailySummary.transactionsCount > 0
                ? dailySummary.totalSales / dailySummary.transactionsCount
                : 0
            )}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Items Sold
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {dailySummary.itemsSold}
          </p>
          <p className="mt-1 text-xs text-slate-500">Units checked out today</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Estimated Gross Profit
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {formatCurrency(dailySummary.estimatedProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Net sales minus item cost</p>
        </div>
      </section>

      {/* Payment Breakdown & Top Products */}
      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Payment Method Breakdown ({selectedDate})
          </h3>
          <div className="mt-4 space-y-3">
            {Object.entries(dailySummary.byPayment).map(([method, amount]) => {
              const percent =
                dailySummary.totalSales > 0
                  ? Math.round((amount / dailySummary.totalSales) * 100)
                  : 0;
              return (
                <div key={method}>
                  <div className="flex justify-between text-sm">
                    <span className="font-medium text-slate-700">{method}</span>
                    <span className="font-semibold text-slate-900">
                      {formatCurrency(amount)}{' '}
                      <span className="text-xs font-normal text-slate-500">
                        ({percent}%)
                      </span>
                    </span>
                  </div>
                  <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100">
                    <div
                      className="h-full rounded-full bg-indigo-600 transition-all"
                      style={{ width: `${percent}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">
            Top Selling Products ({selectedDate})
          </h3>
          <div className="mt-4 space-y-2.5">
            {dailySummary.topProducts.map((item) => (
              <div
                key={item.sku}
                className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="font-mono text-xs text-slate-500">
                    {item.sku} • {item.qty} sold
                  </p>
                </div>
                <span className="font-semibold text-slate-900">
                  {formatCurrency(item.revenue)}
                </span>
              </div>
            ))}

            {dailySummary.topProducts.length === 0 && (
              <p className="py-6 text-center text-sm text-slate-400">
                No completed sales recorded for {selectedDate}.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Bills / Transactions Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 lg:flex-row lg:items-center lg:justify-between">
          <h3 className="text-base font-semibold text-slate-900">
            {showAllDates ? 'All Bills & Transactions' : `Bills on ${selectedDate}`}
          </h3>
          <div className="flex flex-wrap gap-2">
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              {staffNames.map((name) => (
                <option key={name} value={name}>
                  {name === 'All' ? 'All Staff / Counters' : `Staff: ${name}`}
                </option>
              ))}
            </select>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value)}
              className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-700 focus:border-indigo-500 focus:outline-none"
            >
              <option value="All">All Statuses</option>
              <option value="Completed">Completed</option>
              <option value="Partially Returned">Partially Returned</option>
              <option value="Returned">Returned</option>
              <option value="Voided">Voided</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search invoice #, customer, staff..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-64 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Invoice #</th>
                <th className="px-5 py-3">Date &amp; Time</th>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Served By</th>
                <th className="px-5 py-3">Items</th>
                <th className="px-5 py-3">Payment</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Total</th>
                <th className="px-5 py-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {visibleSales.map((sale) => {
                const totalUnits = sale.items.reduce((s, i) => s + i.quantity, 0);
                const isClosedOut =
                  sale.status === 'Voided' || sale.status === 'Returned';

                return (
                  <tr key={sale.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                      {sale.invoiceNumber}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {formatDateTime(sale.createdAt)}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {sale.customerName}
                      {sale.customerPhone && (
                        <p className="text-[11px] font-normal text-slate-500">
                          {formatIndianPhone(sale.customerPhone)}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-xs text-slate-600">
                      {sale.staffName || sale.createdByRole || '—'}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">
                      {totalUnits} {totalUnits === 1 ? 'unit' : 'units'}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{sale.paymentMethod}</td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          sale.status === 'Voided' || sale.status === 'Returned'
                            ? 'bg-rose-100 text-rose-700'
                            : sale.status === 'Partially Returned'
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {sale.status || 'Completed'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                      {formatCurrency(sale.total)}
                      {sale.returnedAmount > 0 && (
                        <p className="text-[11px] font-normal text-rose-600">
                          Returned: -{formatCurrency(sale.returnedAmount)}
                        </p>
                      )}
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(sale)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          View / Print
                        </button>
                        {!isClosedOut && onReturnSale && (
                          <button
                            type="button"
                            onClick={() => openReturnModal(sale)}
                            className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1 text-xs font-medium text-amber-800 hover:bg-amber-100"
                          >
                            Return
                          </button>
                        )}
                        {!isClosedOut && (
                          <button
                            type="button"
                            onClick={() => onVoidSale(sale.id)}
                            className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                          >
                            Void
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}

              {visibleSales.length === 0 && (
                <tr>
                  <td colSpan={9} className="px-5 py-10 text-center text-sm text-slate-500">
                    No bills found for this view. Complete a sale in the POS Billing tab to generate a bill.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Item Return Modal (Admin Only) */}
      {returnTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Process Return — {returnTarget.invoiceNumber}
            </h3>
            <p className="mt-1 text-xs text-slate-500">
              Select quantities to return. Returned items are automatically added back to stock.
            </p>
            <form onSubmit={handleConfirmReturn} className="mt-4 space-y-3">
              {(returnTarget.items || []).map((item) => {
                const remaining = Math.max(0, item.quantity - (item.returnedQuantity || 0));
                return (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 p-3 text-xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">{item.name}</p>
                      <p className="text-slate-500">
                        Returnable: {remaining} (Sold: {item.quantity})
                      </p>
                    </div>
                    <input
                      type="number"
                      min="0"
                      max={remaining}
                      disabled={remaining <= 0}
                      value={returnQuantities[item.productId] ?? 0}
                      onChange={(e) =>
                        setReturnQuantities((prev) => ({
                          ...prev,
                          [item.productId]: Math.min(remaining, Math.max(0, Number(e.target.value) || 0)),
                        }))
                      }
                      className="w-16 rounded-lg border border-slate-300 px-2 py-1 text-center font-semibold"
                    />
                  </div>
                );
              })}
              <div className="flex gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setReturnTarget(null)}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-amber-600 px-3 py-2 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Confirm Return &amp; Restock
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
