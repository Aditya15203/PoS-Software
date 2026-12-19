import { useMemo, useState } from 'react';
import {
  formatCurrency,
  formatDateTime,
  hasPermission,
  roundCurrency,
} from '../data/initialData';

export default function CustomerPortal({
  activeView,
  currentUser,
  products,
  customerSales,
  defaultTaxRate,
  onOpenPaymentCheckout,
  onViewReceipt,
}) {
  const allowedMethods = useMemo(() => {
    const methods = [];
    if (hasPermission(currentUser, 'payments:upi')) methods.push('UPI');
    if (hasPermission(currentUser, 'payments:card')) methods.push('Card');
    return methods;
  }, [currentUser]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [feedback, setFeedback] = useState(null);
  const [orderSearch, setOrderSearch] = useState('');

  const categories = useMemo(() => {
    const unique = Array.from(new Set(products.map((p) => p.category))).sort();
    return ['All', ...unique];
  }, [products]);

  const cartQtyMap = useMemo(() => {
    const map = {};
    for (const item of cart) {
      map[item.productId] = item.quantity;
    }
    return map;
  }, [cart]);

  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((product) => {
      const matchesCategory =
        selectedCategory === 'All' || product.category === selectedCategory;
      const matchesSearch =
        !q ||
        product.name.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const totals = useMemo(() => {
    const subtotal = roundCurrency(
      cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
    );
    const taxAmount = roundCurrency((subtotal * defaultTaxRate) / 100);
    const grandTotal = roundCurrency(subtotal + taxAmount);

    return {
      subtotal,
      taxAmount,
      grandTotal,
      itemCount: cart.reduce((sum, item) => sum + item.quantity, 0),
    };
  }, [cart, defaultTaxRate]);

  const myOrderSummary = useMemo(() => {
    const completed = customerSales.filter((s) => s.status !== 'Voided');
    const totalSpent = roundCurrency(
      completed.reduce((sum, s) => sum + s.total, 0)
    );
    return {
      totalOrders: completed.length,
      totalSpent,
    };
  }, [customerSales]);

  const filteredOrders = useMemo(() => {
    const q = orderSearch.trim().toLowerCase();
    return customerSales.filter(
      (sale) =>
        !q ||
        sale.invoiceNumber.toLowerCase().includes(q) ||
        sale.paymentMethod.toLowerCase().includes(q)
    );
  }, [customerSales, orderSearch]);

  function addToCart(product) {
    setFeedback(null);
    if (product.stock <= 0) {
      setFeedback({ type: 'error', message: `${product.name} is currently out of stock.` });
      return;
    }

    const inCart = cartQtyMap[product.id] || 0;
    if (inCart >= product.stock) {
      setFeedback({
        type: 'error',
        message: `Only ${product.stock} units available for ${product.name}.`,
      });
      return;
    }

    setCart((prev) => {
      const existing = prev.find((item) => item.productId === product.id);
      if (existing) {
        return prev.map((item) =>
          item.productId === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item
        );
      }
      return [
        ...prev,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          price: product.price,
          costPrice: product.costPrice,
          quantity: 1,
        },
      ];
    });
  }

  function updateQuantity(productId, nextQty) {
    const product = products.find((p) => p.id === productId);
    const maxStock = product ? product.stock : nextQty;

    if (nextQty <= 0) {
      setCart((prev) => prev.filter((item) => item.productId !== productId));
      return;
    }
    if (nextQty > maxStock) {
      setFeedback({
        type: 'error',
        message: `Only ${maxStock} units available in stock.`,
      });
      return;
    }

    setCart((prev) =>
      prev.map((item) =>
        item.productId === productId ? { ...item, quantity: nextQty } : item
      )
    );
  }

  function handleCheckout() {
    if (cart.length === 0) {
      setFeedback({ type: 'error', message: 'Add products to your cart before checking out.' });
      return;
    }

    onOpenPaymentCheckout(
      {
        preferredMethod: paymentMethod,
        total: totals.grandTotal,
        itemCount: totals.itemCount,
        customerName: currentUser.name,
        payload: {
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        },
      },
      () => {
        setCart([]);
        setFeedback(null);
      }
    );
  }

  if (activeView === 'orders') {
    return (
      <div className="space-y-6">
        <section className="grid gap-4 sm:grid-cols-2">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              My Completed Orders
            </p>
            <p className="mt-2 text-2xl font-bold text-slate-900">
              {myOrderSummary.totalOrders}
            </p>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
            <p className="text-xs font-medium uppercase tracking-wider text-slate-500">
              My Total Spend
            </p>
            <p className="mt-2 text-2xl font-bold text-emerald-600">
              {formatCurrency(myOrderSummary.totalSpent)}
            </p>
          </div>
        </section>

        <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-slate-200 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-base font-semibold text-slate-900">My Bills &amp; Orders</h2>
              <p className="text-xs text-slate-500">
                Showing orders placed by {currentUser.name} ({currentUser.email})
              </p>
            </div>
            <input
              type="search"
              value={orderSearch}
              onChange={(e) => setOrderSearch(e.target.value)}
              placeholder="Search by invoice # or payment..."
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm sm:w-64 focus:border-emerald-500 focus:outline-none"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Invoice #</th>
                  <th className="px-5 py-3">Date &amp; Time</th>
                  <th className="px-5 py-3">Items</th>
                  <th className="px-5 py-3">Payment</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3 text-right">Total</th>
                  <th className="px-5 py-3 text-right">Receipt</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {filteredOrders.map((sale) => {
                  const units = sale.items.reduce((sum, item) => sum + item.quantity, 0);
                  const isVoided = sale.status === 'Voided';

                  return (
                    <tr key={sale.id} className="hover:bg-slate-50">
                      <td className="px-5 py-3.5 font-mono text-xs font-semibold text-slate-900">
                        {sale.invoiceNumber}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {formatDateTime(sale.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">
                        {units} {units === 1 ? 'item' : 'items'}
                      </td>
                      <td className="px-5 py-3.5 text-slate-600">{sale.paymentMethod}</td>
                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                            isVoided
                              ? 'bg-rose-100 text-rose-700'
                              : 'bg-emerald-100 text-emerald-700'
                          }`}
                        >
                          {sale.status || 'Completed'}
                        </span>
                      </td>
                      <td className="px-5 py-3.5 text-right font-semibold text-slate-900">
                        {formatCurrency(sale.total)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <button
                          type="button"
                          onClick={() => onViewReceipt(sale)}
                          className="rounded-lg border border-slate-300 px-3 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                        >
                          View / Print Bill
                        </button>
                      </td>
                    </tr>
                  );
                })}

                {filteredOrders.length === 0 && (
                  <tr>
                    <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                      You haven&apos;t placed any orders yet. Switch to Shop &amp; Checkout to create your first bill.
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

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Customer Product Browser */}
      <div className="space-y-4 lg:col-span-7 xl:col-span-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search products by name or category..."
            className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-emerald-200"
          />

          <div className="mt-3 flex flex-wrap gap-2">
            {categories.map((category) => (
              <button
                key={category}
                type="button"
                onClick={() => setSelectedCategory(category)}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  selectedCategory === category
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
                }`}
              >
                {category}
              </button>
            ))}
          </div>
        </div>

        {feedback && (
          <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
            {feedback.message}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product) => {
            const inCart = cartQtyMap[product.id] || 0;
            const remaining = Math.max(0, product.stock - inCart);
            const isOutOfStock = product.stock <= 0;

            return (
              <button
                key={product.id}
                type="button"
                disabled={isOutOfStock || remaining <= 0}
                onClick={() => addToCart(product)}
                className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  isOutOfStock || remaining <= 0
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-65'
                    : 'border-slate-200 bg-white shadow-xs hover:border-emerald-400 hover:shadow-md'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">
                      {product.category}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        isOutOfStock
                          ? 'bg-rose-100 text-rose-700'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {isOutOfStock ? 'Out of stock' : `${remaining} available`}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-semibold text-slate-900 group-hover:text-emerald-700">
                    {product.name}
                  </h3>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-base font-bold text-slate-900">
                    {formatCurrency(product.price)}
                  </span>
                  <span className="text-xs font-medium text-emerald-600">
                    {inCart > 0 ? `${inCart} in cart • +1` : '+ Add to cart'}
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right: Customer Cart & Self-Checkout */}
      <div className="lg:col-span-5 xl:col-span-4">
        <div className="sticky top-6 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Your Cart</h2>
              <p className="text-xs text-slate-500">
                {totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'} • Ordering as{' '}
                {currentUser.name}
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  setCart([]);
                  setCashReceived('');
                  setFeedback(null);
                }}
                className="text-xs font-medium text-rose-600 hover:text-rose-700"
              >
                Clear
              </button>
            )}
          </div>

          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto px-5">
            {cart.map((item) => (
              <div key={item.productId} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">{formatCurrency(item.price)} each</p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, item.quantity - 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    −
                  </button>
                  <span className="w-7 text-center text-sm font-semibold text-slate-900">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, item.quantity + 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    +
                  </button>
                </div>

                <div className="w-20 text-right">
                  <p className="text-sm font-semibold text-slate-900">
                    {formatCurrency(item.price * item.quantity)}
                  </p>
                  <button
                    type="button"
                    onClick={() => updateQuantity(item.productId, 0)}
                    className="text-[11px] text-rose-500 hover:text-rose-700"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}

            {cart.length === 0 && (
              <div className="py-10 text-center text-sm text-slate-400">
                Select products on the left to build your order.
              </div>
            )}
          </div>

          <div className="space-y-3 border-t border-slate-200 bg-slate-50/70 p-5">
            <div className="space-y-1.5 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>Tax ({defaultTaxRate}%)</span>
                <span>{formatCurrency(totals.taxAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold text-slate-900">
                <span>Total</span>
                <span>{formatCurrency(totals.grandTotal)}</span>
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Payment Method
              </label>
              <div className="mt-1.5 grid grid-cols-2 gap-2">
                {allowedMethods.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                      paymentMethod === method
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-700'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {method === 'Card' ? 'Card' : 'UPI QR/ID'}
                  </button>
                ))}
              </div>
            </div>

            <button
              type="button"
              disabled={cart.length === 0 || allowedMethods.length === 0}
              onClick={handleCheckout}
              className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:bg-slate-300"
            >
              Proceed to Payment ({formatCurrency(totals.grandTotal)})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
