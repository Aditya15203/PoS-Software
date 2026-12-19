import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import {
  formatCurrency,
  formatIndianPhone,
  isValidIndianPhone,
} from '../data/initialData';

const DEMAND_TIER_OPTIONS = [
  { value: 'all', label: 'All Demand Tiers' },
  { value: 'high', label: 'High Demand (₹25+ or 3+ orders)' },
  { value: 'growing', label: 'Growing Demand (1-2 orders)' },
  { value: 'new', label: 'New / Prospect (0 orders)' },
];

const MIN_ORDER_OPTIONS = [
  { value: '0', label: 'Any Order Count' },
  { value: '1', label: '1+ Completed Orders' },
  { value: '2', label: '2+ Completed Orders' },
  { value: '3', label: '3+ Completed Orders' },
];

const SORT_OPTIONS = [
  { value: 'demand_spent', label: 'Demand: Highest Spend' },
  { value: 'demand_orders', label: 'Demand: Most Orders' },
  { value: 'name_asc', label: 'Name (A → Z)' },
  { value: 'name_desc', label: 'Name (Z → A)' },
  { value: 'newest', label: 'Newest Accounts' },
];

const TIER_BADGE = {
  'High Demand': 'bg-indigo-100 text-indigo-800',
  'Growing Demand': 'bg-emerald-100 text-emerald-700',
  'New / Prospect': 'bg-slate-100 text-slate-600',
};

export default function CustomersDirectory({
  canManageCustomers = true,
  canSelectForBilling = true,
  onSelectForBilling,
}) {
  const [query, setQuery] = useState('');
  const [demandTier, setDemandTier] = useState('all');
  const [category, setCategory] = useState('all');
  const [minOrders, setMinOrders] = useState('0');
  const [sortBy, setSortBy] = useState('demand_spent');

  const [customers, setCustomers] = useState([]);
  const [summary, setSummary] = useState({
    totalMatched: 0,
    highDemandCount: 0,
    growingDemandCount: 0,
    newProspectCount: 0,
    totalRevenueMatched: 0,
  });
  const [availableCategories, setAvailableCategories] = useState([]);
  const [appliedRules, setAppliedRules] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [saving, setSaving] = useState(false);

  const fetchCustomers = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await api.searchCustomers({
        q: query,
        demandTier,
        category,
        minOrders,
        sortBy,
      });
      setCustomers(res.customers || []);
      if (res.summary) setSummary(res.summary);
      if (res.availableCategories) setAvailableCategories(res.availableCategories);
      if (res.queryInfo?.appliedRules) setAppliedRules(res.queryInfo.appliedRules);
    } catch (err) {
      setError(err.message || 'Could not load customer records.');
    } finally {
      setLoading(false);
    }
  }, [query, demandTier, category, minOrders, sortBy]);

  useEffect(() => {
    const timer = setTimeout(() => {
      fetchCustomers();
    }, 120);
    return () => clearTimeout(timer);
  }, [fetchCustomers]);

  function handleResetFilters() {
    setQuery('');
    setDemandTier('all');
    setCategory('all');
    setMinOrders('0');
    setSortBy('demand_spent');
  }

  async function handleAddCustomer(event) {
    event.preventDefault();
    if (!canManageCustomers) return;
    setError('');
    if (!isValidIndianPhone(phone)) {
      setError('Enter a valid 10-digit Indian mobile number (e.g. +91 98765 43210).');
      return;
    }
    setSaving(true);
    try {
      await api.createCustomer({
        name,
        email,
        phone: formatIndianPhone(phone),
      });
      setName('');
      setEmail('');
      setPhone('');
      await fetchCustomers();
    } catch (err) {
      setError(err.message || 'Could not add customer.');
    } finally {
      setSaving(false);
    }
  }

  const hasActiveFilters =
    query.trim() !== '' ||
    demandTier !== 'all' ||
    category !== 'all' ||
    minOrders !== '0' ||
    sortBy !== 'demand_spent';

  return (
    <div className="space-y-6">
      {/* Demand KPI Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Matched Customers
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.totalMatched}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            High Demand Buyers
          </p>
          <p className="mt-2 text-2xl font-bold text-indigo-600">
            {summary.highDemandCount}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Growing / New
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">
            {summary.growingDemandCount} /{' '}
            <span className="text-slate-500">{summary.newProspectCount}</span>
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Matched Customer Revenue
          </p>
          <p className="mt-2 text-2xl font-bold text-emerald-600">
            {formatCurrency(summary.totalRevenueMatched)}
          </p>
        </div>
      </section>

      {/* Filter UI + Filter Dropdowns */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Customer Demand Filter &amp; Search
            </h2>
            <p className="text-xs text-slate-500">
              Search customers by name, phone, or shopping activity.
            </p>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="rounded-xl border border-slate-300 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Reset Filters
            </button>
          )}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, email, phone..."
            className="rounded-xl border border-slate-300 bg-slate-50 px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />

          <select
            aria-label="Demand Tier Filter"
            value={demandTier}
            onChange={(e) => setDemandTier(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {DEMAND_TIER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Category Demand Filter"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            <option value="all">All Product Categories</option>
            {availableCategories.map((cat) => (
              <option key={cat} value={cat}>
                Bought: {cat}
              </option>
            ))}
          </select>

          <select
            aria-label="Minimum Orders Filter"
            value={minOrders}
            onChange={(e) => setMinOrders(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {MIN_ORDER_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>

          <select
            aria-label="Sort Customers"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
            className="rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 focus:border-indigo-500 focus:outline-none"
          >
            {SORT_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Active Filter Rules Pill Bar */}
        {appliedRules.length > 0 && (
          <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-3">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
              Active Filters:
            </span>
            {appliedRules.map((rule) => (
              <span
                key={rule}
                className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-[11px] font-medium text-indigo-700"
              >
                {rule}
              </span>
            ))}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      {canManageCustomers && (
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <h3 className="text-sm font-semibold text-slate-900">Add New Customer</h3>
          <form onSubmit={handleAddCustomer} className="mt-3 grid gap-3 sm:grid-cols-4">
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Full name *"
              required
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email address *"
              required
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <input
              type="text"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 98765 43210 (optional)"
              className="rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={saving}
              className="rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Adding...' : '+ Add Customer'}
            </button>
          </form>
        </section>
      )}

      {/* Customer Results Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Customer</th>
                <th className="px-5 py-3">Phone</th>
                <th className="px-5 py-3">Demand Tier</th>
                <th className="px-5 py-3">Top Category</th>
                <th className="px-5 py-3 text-center">Orders</th>
                <th className="px-5 py-3 text-center">Units</th>
                <th className="px-5 py-3 text-right">Total Spent</th>
                {canSelectForBilling && <th className="px-5 py-3 text-right">Action</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {customers.map((customer) => (
                <tr key={customer.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5">
                    <p className="font-semibold text-slate-900">{customer.name}</p>
                    <p className="font-mono text-xs text-slate-500">{customer.email}</p>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {formatIndianPhone(customer.phone) || '—'}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        TIER_BADGE[customer.demandTier] || 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {customer.demandTier}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {customer.topCategory || '—'}
                  </td>
                  <td className="px-5 py-3.5 text-center font-medium text-slate-900">
                    {customer.orderCount}
                  </td>
                  <td className="px-5 py-3.5 text-center text-slate-600">
                    {customer.totalUnits || 0}
                  </td>
                  <td className="px-5 py-3.5 text-right font-semibold text-emerald-700">
                    {formatCurrency(customer.totalSpent)}
                  </td>
                  {canSelectForBilling && (
                    <td className="px-5 py-3.5 text-right">
                      <button
                        type="button"
                        onClick={() => onSelectForBilling(customer)}
                        className="rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                      >
                        Select for Bill
                      </button>
                    </td>
                  )}
                </tr>
              ))}

              {!loading && customers.length === 0 && (
                <tr>
                  <td
                    colSpan={canSelectForBilling ? 8 : 7}
                    className="px-5 py-10 text-center text-sm text-slate-500"
                  >
                    No customers match the active demand filters.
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
