import { useMemo, useState } from 'react';
import { PRODUCT_CATEGORIES, formatCurrency } from '../data/initialData';

const EMPTY_FORM = {
  id: null,
  name: '',
  sku: '',
  category: PRODUCT_CATEGORIES[0],
  costPrice: '',
  price: '',
  taxRate: '5',
  stock: '',
  lowStockThreshold: '5',
};

export default function InventoryManager({
  products,
  onSaveProduct,
  onAdjustStock,
  onDeleteProduct,
}) {
  const [form, setForm] = useState(EMPTY_FORM);
  const [search, setSearch] = useState('');
  const [stockFilter, setStockFilter] = useState('All');
  const [formError, setFormError] = useState('');

  const summary = useMemo(() => {
    const totalSkus = products.length;
    const totalUnits = products.reduce((sum, p) => sum + p.stock, 0);
    const retailValue = products.reduce((sum, p) => sum + p.price * p.stock, 0);
    const lowStockCount = products.filter(
      (p) => p.stock > 0 && p.stock <= (p.lowStockThreshold ?? 5)
    ).length;
    const outOfStockCount = products.filter((p) => p.stock <= 0).length;
    return { totalSkus, totalUnits, retailValue, lowStockCount, outOfStockCount };
  }, [products]);

  const filteredProducts = useMemo(() => {
    const q = search.trim().toLowerCase();
    return products.filter((product) => {
      const matchesSearch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.sku.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q);

      if (!matchesSearch) return false;
      if (stockFilter === 'Low Stock') {
        return product.stock > 0 && product.stock <= (product.lowStockThreshold ?? 5);
      }
      if (stockFilter === 'Out of Stock') {
        return product.stock <= 0;
      }
      if (stockFilter === 'In Stock') {
        return product.stock > (product.lowStockThreshold ?? 5);
      }
      return true;
    });
  }, [products, search, stockFilter]);

  function handleSubmit(event) {
    event.preventDefault();
    setFormError('');

    const name = form.name.trim();
    const sku = form.sku.trim().toUpperCase();
    const category = form.category.trim() || 'General';
    const costPrice = Number(form.costPrice) || 0;
    const price = Number(form.price);
    const stock = Number.parseInt(form.stock, 10);
    const lowStockThreshold = Math.max(0, Number.parseInt(form.lowStockThreshold, 10) || 5);

    if (!name || !sku) {
      setFormError('Product name and SKU are required.');
      return;
    }
    if (!Number.isFinite(price) || price <= 0) {
      setFormError('Selling price must be greater than 0.');
      return;
    }
    if (!Number.isFinite(stock) || stock < 0) {
      setFormError('Stock quantity must be 0 or higher.');
      return;
    }

    const duplicateSku = products.find(
      (p) => p.sku.toUpperCase() === sku && p.id !== form.id
    );
    if (duplicateSku) {
      setFormError(`SKU "${sku}" is already assigned to ${duplicateSku.name}.`);
      return;
    }

    onSaveProduct({
      id: form.id,
      name,
      sku,
      category,
      costPrice: Math.max(0, costPrice),
      price,
      taxRate: Math.max(0, Number(form.taxRate) || 0),
      stock,
      lowStockThreshold,
    });

    setForm(EMPTY_FORM);
  }

  function handleEditClick(product) {
    setFormError('');
    setForm({
      id: product.id,
      name: product.name,
      sku: product.sku,
      category: product.category,
      costPrice: String(product.costPrice ?? 0),
      price: String(product.price),
      taxRate: String(product.taxRate ?? 5),
      stock: String(product.stock),
      lowStockThreshold: String(product.lowStockThreshold ?? 5),
    });
  }

  return (
    <div className="space-y-6">
      {/* Inventory KPI Summary */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Products
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.totalSkus}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Total Stock Units
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900">{summary.totalUnits}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Inventory Retail Value
          </p>
          <p className="mt-2 text-2xl font-bold text-indigo-600">
            {formatCurrency(summary.retailValue)}
          </p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
            Stock Alerts
          </p>
          <p className="mt-2 text-2xl font-bold text-amber-600">
            {summary.lowStockCount} low /{' '}
            <span className="text-rose-600">{summary.outOfStockCount} out</span>
          </p>
        </div>
      </section>

      {/* Add / Edit Product Form */}
      <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              {form.id ? 'Edit Product' : 'Add New Product'}
            </h2>
            <p className="text-xs text-slate-500">
              Add products to your POS catalog and set stock alert thresholds.
            </p>
          </div>
          {form.id && (
            <button
              type="button"
              onClick={() => {
                setForm(EMPTY_FORM);
                setFormError('');
              }}
              className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel Edit
            </button>
          )}
        </div>

        {formError && (
          <div className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-sm text-rose-700">
            {formError}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div>
            <label className="block text-xs font-medium text-slate-600">Product Name *</label>
            <input
              type="text"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="e.g. Green Tea Bottle"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">SKU / Barcode *</label>
            <input
              type="text"
              value={form.sku}
              onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
              placeholder="e.g. BEV-1009"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Category</label>
            <input
              list="pos-categories"
              value={form.category}
              onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}
              placeholder="Select or type category"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
            <datalist id="pos-categories">
              {PRODUCT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} />
              ))}
            </datalist>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Cost Price (₹)</label>
            <input
              type="number"
              min="0"
              step="0.01"
              value={form.costPrice}
              onChange={(e) => setForm((f) => ({ ...f, costPrice: e.target.value }))}
              placeholder="0.00"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Selling Price (₹) *</label>
            <input
              type="number"
              min="0.01"
              step="0.01"
              value={form.price}
              onChange={(e) => setForm((f) => ({ ...f, price: e.target.value }))}
              placeholder="0.00"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Stock Quantity *</label>
            <input
              type="number"
              min="0"
              step="1"
              value={form.stock}
              onChange={(e) => setForm((f) => ({ ...f, stock: e.target.value }))}
              placeholder="0"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              required
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">GST / Tax (%)</label>
            <input
              type="number"
              min="0"
              step="0.1"
              value={form.taxRate}
              onChange={(e) => setForm((f) => ({ ...f, taxRate: e.target.value }))}
              placeholder="5"
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-600">Low Stock Alert At</label>
            <input
              type="number"
              min="0"
              step="1"
              value={form.lowStockThreshold}
              onChange={(e) => setForm((f) => ({ ...f, lowStockThreshold: e.target.value }))}
              className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
            />
          </div>

          <div className="flex items-end sm:col-span-2 lg:col-span-1">
            <button
              type="submit"
              className="w-full rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-indigo-700"
            >
              {form.id ? 'Update Product' : 'Add Product to Inventory'}
            </button>
          </div>
        </form>
      </section>

      {/* Inventory Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {['All', 'In Stock', 'Low Stock', 'Out of Stock'].map((filter) => (
              <button
                key={filter}
                type="button"
                onClick={() => setStockFilter(filter)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  stockFilter === filter
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {filter}
              </button>
            ))}
          </div>

          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search inventory by name, SKU, category..."
            className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-72 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">SKU</th>
                <th className="px-5 py-3">Product</th>
                <th className="px-5 py-3">Category</th>
                <th className="px-5 py-3 text-right">Cost</th>
                <th className="px-5 py-3 text-right">Price</th>
                <th className="px-5 py-3 text-right">GST %</th>
                <th className="px-5 py-3 text-center">Stock</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Quick Restock &amp; Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {filteredProducts.map((product) => {
                const isOut = product.stock <= 0;
                const isLow =
                  !isOut && product.stock <= (product.lowStockThreshold ?? 5);

                return (
                  <tr key={product.id} className="hover:bg-slate-50">
                    <td className="px-5 py-3.5 font-mono text-xs text-slate-500">
                      {product.sku}
                    </td>
                    <td className="px-5 py-3.5 font-medium text-slate-900">
                      {product.name}
                    </td>
                    <td className="px-5 py-3.5 text-slate-600">{product.category}</td>
                    <td className="px-5 py-3.5 text-right text-slate-500">
                      {formatCurrency(product.costPrice)}
                    </td>
                    <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                      {formatCurrency(product.price)}
                    </td>
                    <td className="px-5 py-3.5 text-right text-slate-600">
                      {product.taxRate ?? 5}%
                    </td>
                    <td className="px-5 py-3.5 text-center font-semibold text-slate-900">
                      {product.stock}
                    </td>
                    <td className="px-5 py-3.5">
                      <span
                        className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                          isOut
                            ? 'bg-rose-100 text-rose-700'
                            : isLow
                            ? 'bg-amber-100 text-amber-800'
                            : 'bg-emerald-100 text-emerald-700'
                        }`}
                      >
                        {isOut ? 'Out of Stock' : isLow ? 'Low Stock' : 'In Stock'}
                      </span>
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onAdjustStock(product.id, -1)}
                          disabled={product.stock <= 0}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-40"
                          title="Decrease stock by 1"
                        >
                          -1
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustStock(product.id, 1)}
                          className="rounded-lg border border-slate-300 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                          title="Increase stock by 1"
                        >
                          +1
                        </button>
                        <button
                          type="button"
                          onClick={() => onAdjustStock(product.id, 10)}
                          className="rounded-lg border border-indigo-200 bg-indigo-50 px-2 py-1 text-xs font-medium text-indigo-700 hover:bg-indigo-100"
                          title="Add 10 units"
                        >
                          +10
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEditClick(product)}
                          className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeleteProduct(product.id)}
                          className="rounded-lg border border-rose-200 px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}

              {filteredProducts.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-5 py-10 text-center text-sm text-slate-500">
                    No inventory items match your filter.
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
