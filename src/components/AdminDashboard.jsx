import { useMemo } from 'react';
import { formatCurrency, getLocalDateKey } from '../data/initialData';

export default function AdminDashboard({ products, sales, onNavigate }) {
  const todayKey = getLocalDateKey();

  const stats = useMemo(() => {
    const todayBills = sales.filter(
      (s) => s.status !== 'Voided' && getLocalDateKey(s.createdAt) === todayKey
    );

    let todaySales = 0;
    let totalTax = 0;
    let totalCost = 0;

    for (const sale of todayBills) {
      const effectiveTotal = Math.max(0, sale.total - (sale.returnedAmount || 0));
      todaySales += effectiveTotal;
      const ratio = sale.total > 0 ? effectiveTotal / sale.total : 1;
      totalTax += (sale.taxAmount || 0) * ratio;

      for (const item of sale.items || []) {
        const netQty = Math.max(0, item.quantity - (item.returnedQuantity || 0));
        totalCost += (item.costPrice || 0) * netQty;
      }
    }

    const netProfit = todaySales - totalTax - totalCost;
    const lowStockProducts = products.filter(
      (p) => p.stock <= (p.lowStockThreshold ?? 5)
    );

    return {
      todaySales,
      netProfit,
      billsCount: todayBills.length,
      lowStockProducts,
    };
  }, [products, sales, todayKey]);

  return (
    <div className="space-y-6">
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Today&apos;s Total Sales
          </p>
          <p className="mt-2 text-2xl font-bold text-indigo-600">
            {formatCurrency(stats.todaySales)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Date: {todayKey}</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Today&apos;s Net Profit
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {formatCurrency(stats.netProfit)}
          </p>
          <p className="mt-1 text-xs text-slate-500">Selling minus purchase cost &amp; tax</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Bills Generated
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{stats.billsCount}</p>
          <p className="mt-1 text-xs text-slate-500">Completed bills today</p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Low-Stock Alerts
          </p>
          <p className="mt-2 text-2xl font-bold text-amber-600">
            {stats.lowStockProducts.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">Items at or below alert threshold</p>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-base font-semibold text-slate-900">Quick Management Actions</h3>
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <button
              type="button"
              onClick={() => onNavigate('pos')}
              className="rounded-xl border border-indigo-200 bg-indigo-50 p-4 text-left transition hover:bg-indigo-100"
            >
              <p className="text-sm font-semibold text-indigo-900">Open POS Billing</p>
              <p className="mt-1 text-xs text-indigo-700">Create bills, accept Cash/UPI/Card</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('staff')}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-slate-100"
            >
              <p className="text-sm font-semibold text-slate-900">Manage Billing Staff</p>
              <p className="mt-1 text-xs text-slate-600">Create staff, toggle access, set PIN</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('reconciliation')}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-slate-100"
            >
              <p className="text-sm font-semibold text-slate-900">Staff Cash Reconciliation</p>
              <p className="mt-1 text-xs text-slate-600">Check cash drawer variance &amp; shifts</p>
            </button>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="rounded-xl border border-slate-200 bg-slate-50 p-4 text-left transition hover:bg-slate-100"
            >
              <p className="text-sm font-semibold text-slate-900">Inventory &amp; Pricing</p>
              <p className="mt-1 text-xs text-slate-600">Edit purchase/selling price &amp; GST %</p>
            </button>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-slate-900">Low-Stock Alerts</h3>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Restock in Inventory →
            </button>
          </div>
          <div className="mt-4 space-y-2.5">
            {stats.lowStockProducts.slice(0, 6).map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between rounded-xl bg-amber-50/70 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <p className="font-medium text-slate-900">{item.name}</p>
                  <p className="font-mono text-xs text-slate-500">{item.sku}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                    item.stock <= 0
                      ? 'bg-rose-100 text-rose-700'
                      : 'bg-amber-100 text-amber-800'
                  }`}
                >
                  {item.stock <= 0 ? 'Out of Stock' : `${item.stock} left`}
                </span>
              </div>
            ))}
            {stats.lowStockProducts.length === 0 && (
              <p className="py-6 text-center text-sm text-emerald-700">
                All products are well stocked!
              </p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
