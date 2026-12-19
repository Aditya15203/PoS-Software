import { useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import {
  formatCurrency,
  formatDateTime,
  formatIndianPhone,
  hasPermission,
  isValidIndianPhone,
  roundCurrency,
} from '../data/initialData';
import AdminPinModal from './AdminPinModal';

export default function PosTerminal({
  currentUser,
  products,
  defaultTaxRate,
  selectedCustomer,
  onSelectCustomer,
  heldBills = [],
  onHoldBill,
  onDeleteHeldBill,
  onOpenPaymentCheckout,
  onGoToInventory,
}) {
  const canDiscount = hasPermission(currentUser, 'pos:discount');
  const canUnlimitedDiscount = hasPermission(currentUser, 'pos:discount_unlimited');
  const canOverrideTax = hasPermission(currentUser, 'pos:tax_override');
  const canHoldBills = hasPermission(currentUser, 'pos:hold');
  const canManageInventory = hasPermission(currentUser, 'inventory:manage');
  const canViewCustomers = hasPermission(currentUser, 'customers:view');

  const allowedMethods = useMemo(() => {
    const methods = [];
    if (hasPermission(currentUser, 'payments:cash')) methods.push('Cash');
    if (hasPermission(currentUser, 'payments:upi')) methods.push('UPI');
    if (hasPermission(currentUser, 'payments:card')) methods.push('Card');
    return methods;
  }, [currentUser]);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('All');
  const [cart, setCart] = useState([]);
  const [customerName, setCustomerName] = useState(
    selectedCustomer?.name || 'Walk-in Customer'
  );
  const [customerPhone, setCustomerPhone] = useState(selectedCustomer?.phone || '');
  const [customerSearch, setCustomerSearch] = useState('');
  const [customerDemandFilter, setCustomerDemandFilter] = useState('all');
  const [customerMatches, setCustomerMatches] = useState([]);
  const [showCustomerDropdown, setShowCustomerDropdown] = useState(false);
  const [showHeldBills, setShowHeldBills] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [discountType, setDiscountType] = useState('percent');
  const [discountValue, setDiscountValue] = useState('');
  const [taxRate, setTaxRate] = useState(String(defaultTaxRate));
  const [paymentMethod, setPaymentMethod] = useState('Cash');
  const [cashReceived, setCashReceived] = useState('');
  const [feedback, setFeedback] = useState(null);

  useEffect(() => {
    if (selectedCustomer) {
      setCustomerName(selectedCustomer.name);
      setCustomerPhone(selectedCustomer.phone || '');
    }
  }, [selectedCustomer]);

  useEffect(() => {
    if (!canViewCustomers) return undefined;
    if (!showCustomerDropdown && !customerSearch.trim() && customerDemandFilter === 'all') {
      return undefined;
    }
    let active = true;
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchCustomers({
          q: customerSearch,
          demandTier: customerDemandFilter,
        });
        if (active) setCustomerMatches(res.customers || []);
      } catch {
        // Ignore transient lookup errors
      }
    }, 100);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [canViewCustomers, customerSearch, customerDemandFilter, showCustomerDropdown]);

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
        product.sku.toLowerCase().includes(q) ||
        product.category.toLowerCase().includes(q);
      return matchesCategory && matchesSearch;
    });
  }, [products, selectedCategory, searchQuery]);

  const totals = useMemo(() => {
    const subtotal = roundCurrency(
      cart.reduce((sum, item) => sum + item.price * item.quantity, 0)
    );
    const rawDiscount = canDiscount ? Math.max(0, Number(discountValue) || 0) : 0;
    const discountAmount = roundCurrency(
      discountType === 'percent'
        ? Math.min(subtotal, (subtotal * Math.min(rawDiscount, 100)) / 100)
        : Math.min(subtotal, rawDiscount)
    );
    const taxableBase = roundCurrency(Math.max(0, subtotal - discountAmount));
    const numericTaxRate = canOverrideTax
      ? Math.max(0, Number(taxRate) || 0)
      : defaultTaxRate;
    const taxAmount = roundCurrency((taxableBase * numericTaxRate) / 100);
    const grandTotal = roundCurrency(taxableBase + taxAmount);

    const numericCash = roundCurrency(cashReceived);
    const changeDue =
      paymentMethod === 'Cash' ? roundCurrency(Math.max(0, numericCash - grandTotal)) : 0;

    return {
      subtotal,
      discountAmount,
      numericTaxRate,
      taxAmount,
      grandTotal,
      numericCash,
      changeDue,
      itemCount: cart.reduce((sum, item) => sum + item.quantity, 0),
    };
  }, [
    cart,
    canDiscount,
    canOverrideTax,
    defaultTaxRate,
    discountType,
    discountValue,
    taxRate,
    cashReceived,
    paymentMethod,
  ]);

  function addToCart(product) {
    setFeedback(null);
    if (product.stock <= 0) {
      setFeedback({ type: 'error', message: `${product.name} is out of stock.` });
      return;
    }

    const inCart = cartQtyMap[product.id] || 0;
    if (inCart >= product.stock) {
      setFeedback({
        type: 'error',
        message: `Maximum available stock (${product.stock}) already in cart for ${product.name}.`,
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

  function updateCartQuantity(productId, nextQty) {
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

  function handleSearchKeyDown(event) {
    if (event.key !== 'Enter') return;
    const q = searchQuery.trim().toLowerCase();
    if (!q) return;

    const exactSku = products.find((p) => p.sku.toLowerCase() === q);
    if (exactSku) {
      event.preventDefault();
      addToCart(exactSku);
      setSearchQuery('');
    }
  }

  function handleClearCart() {
    setCart([]);
    setCustomerName('Walk-in Customer');
    setCustomerPhone('');
    setDiscountValue('');
    setCashReceived('');
    setFeedback(null);
    onSelectCustomer?.(null);
  }

  async function handleHoldCurrentBill() {
    if (cart.length === 0) {
      setFeedback({ type: 'error', message: 'Add items to the cart before holding a bill.' });
      return;
    }
    try {
      await onHoldBill({
        customerName: customerName.trim() || 'Walk-in Customer',
        customerPhone: formatIndianPhone(customerPhone),
        items: cart,
        discountType,
        discountValue,
      });
      handleClearCart();
      setFeedback({ type: 'success', message: 'Bill placed on hold. You can resume it anytime.' });
    } catch (err) {
      setFeedback({ type: 'error', message: err.message || 'Could not hold bill.' });
    }
  }

  async function handleResumeHeldBill(held) {
    setCart(held.items || []);
    setCustomerName(held.customerName || 'Walk-in Customer');
    setCustomerPhone(held.customerPhone || '');
    setDiscountType(held.discountType || 'percent');
    setDiscountValue(held.discountValue || '');
    setShowHeldBills(false);
    setFeedback({ type: 'success', message: `Resumed held bill for ${held.customerName}.` });
    await onDeleteHeldBill?.(held.id);
  }

  function proceedToPaymentModal(verifiedAdminPin = '') {
    if (!isValidIndianPhone(customerPhone)) {
      setFeedback({
        type: 'error',
        message: 'Enter a valid 10-digit Indian mobile number (or leave blank).',
      });
      return;
    }
    const resolvedName = customerName.trim() || 'Walk-in Customer';
    onOpenPaymentCheckout(
      {
        preferredMethod: paymentMethod,
        initialCashReceived: cashReceived,
        total: totals.grandTotal,
        itemCount: totals.itemCount,
        customerName: resolvedName,
        payload: {
          customerId: selectedCustomer?.id || null,
          customerEmail: selectedCustomer?.email || null,
          customerName: resolvedName,
          customerPhone: formatIndianPhone(customerPhone),
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
          discountAmount: totals.discountAmount,
          taxRate: totals.numericTaxRate,
          ...(verifiedAdminPin ? { adminPin: verifiedAdminPin } : {}),
        },
      },
      () => {
        setCart([]);
        setCustomerName('Walk-in Customer');
        setCustomerPhone('');
        setCustomerSearch('');
        onSelectCustomer?.(null);
        setDiscountValue('');
        setCashReceived('');
        setFeedback(null);
      }
    );
  }

  function handleCheckout() {
    if (cart.length === 0) {
      setFeedback({ type: 'error', message: 'Add at least one product to generate a bill.' });
      return;
    }

    const maxAllowedSelfDiscount = roundCurrency(totals.subtotal * 0.1);
    if (!canUnlimitedDiscount && totals.discountAmount > maxAllowedSelfDiscount + 0.01) {
      setShowPinModal(true);
      return;
    }

    proceedToPaymentModal();
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Product Catalog */}
      <div className="space-y-4 lg:col-span-7 xl:col-span-8">
        <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <div className="relative flex-1">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKeyDown}
                placeholder="Search product name or scan/type SKU & press Enter..."
                className="w-full rounded-xl border border-slate-300 bg-slate-50 px-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            {canHoldBills && (
              <button
                type="button"
                onClick={() => setShowHeldBills((v) => !v)}
                className={`rounded-xl border px-4 py-2.5 text-sm font-medium transition ${
                  heldBills.length > 0
                    ? 'border-amber-300 bg-amber-50 text-amber-800 hover:bg-amber-100'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                Held Bills ({heldBills.length})
              </button>
            )}
            {canManageInventory && (
              <button
                type="button"
                onClick={onGoToInventory}
                className="rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-50"
              >
                + Add / Manage Products
              </button>
            )}
          </div>

          {canHoldBills && showHeldBills && (
            <div className="mt-3 rounded-xl border border-amber-200 bg-amber-50/70 p-3">
              <div className="flex items-center justify-between">
                <p className="text-xs font-semibold text-amber-900">
                  Parked / Held Bills ({heldBills.length})
                </p>
                <button
                  type="button"
                  onClick={() => setShowHeldBills(false)}
                  className="text-xs font-medium text-amber-700 hover:underline"
                >
                  Hide
                </button>
              </div>
              <div className="mt-2 space-y-2">
                {heldBills.map((hb) => (
                  <div
                    key={hb.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-xs shadow-2xs"
                  >
                    <div>
                      <p className="font-semibold text-slate-900">
                        {hb.customerName} {hb.customerPhone ? `• ${hb.customerPhone}` : ''}
                      </p>
                      <p className="text-[11px] text-slate-500">
                        {hb.items?.length || 0} line items • {formatDateTime(hb.createdAt)}
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => handleResumeHeldBill(hb)}
                        className="rounded-lg bg-indigo-600 px-2.5 py-1 font-semibold text-white hover:bg-indigo-700"
                      >
                        Resume
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteHeldBill?.(hb.id)}
                        className="rounded-lg border border-rose-200 px-2 py-1 font-semibold text-rose-600 hover:bg-rose-50"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                ))}
                {heldBills.length === 0 && (
                  <p className="text-xs text-amber-800">No bills currently on hold.</p>
                )}
              </div>
            </div>
          )}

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
          <div
            className={`rounded-xl border px-4 py-3 text-sm font-medium ${
              feedback.type === 'error'
                ? 'border-rose-200 bg-rose-50 text-rose-700'
                : 'border-emerald-200 bg-emerald-50 text-emerald-700'
            }`}
          >
            {feedback.message}
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {filteredProducts.map((product) => {
            const inCart = cartQtyMap[product.id] || 0;
            const remaining = Math.max(0, product.stock - inCart);
            const isOutOfStock = product.stock <= 0;
            const isLowStock =
              !isOutOfStock && product.stock <= (product.lowStockThreshold ?? 5);

            return (
              <button
                key={product.id}
                type="button"
                disabled={isOutOfStock || remaining <= 0}
                onClick={() => addToCart(product)}
                className={`group flex flex-col justify-between rounded-2xl border p-4 text-left transition ${
                  isOutOfStock || remaining <= 0
                    ? 'cursor-not-allowed border-slate-200 bg-slate-100/70 opacity-65'
                    : 'border-slate-200 bg-white shadow-xs hover:border-indigo-400 hover:shadow-md active:scale-[0.99]'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <span className="rounded-md bg-slate-100 px-2 py-0.5 font-mono text-[11px] font-medium text-slate-600">
                      {product.sku}
                    </span>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${
                        isOutOfStock
                          ? 'bg-rose-100 text-rose-700'
                          : isLowStock
                          ? 'bg-amber-100 text-amber-800'
                          : 'bg-emerald-100 text-emerald-700'
                      }`}
                    >
                      {isOutOfStock ? 'Out of stock' : `${remaining} left`}
                    </span>
                  </div>
                  <h3 className="mt-2.5 text-sm font-semibold text-slate-900 group-hover:text-indigo-700">
                    {product.name}
                  </h3>
                  <p className="mt-0.5 text-xs text-slate-500">{product.category}</p>
                </div>

                <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3">
                  <span className="text-base font-bold text-slate-900">
                    {formatCurrency(product.price)}
                  </span>
                  <span className="text-xs font-medium text-indigo-600">
                    {inCart > 0 ? `${inCart} in cart • +1` : '+ Add to bill'}
                  </span>
                </div>
              </button>
            );
          })}

          {filteredProducts.length === 0 && (
            <div className="col-span-full rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
              No products match your search or selected category.
            </div>
          )}
        </div>
      </div>

      {/* Right: Current Bill / Cart */}
      <div className="lg:col-span-5 xl:col-span-4">
        <div className="sticky top-6 flex flex-col rounded-2xl border border-slate-200 bg-white shadow-sm">
          <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Current Bill</h2>
              <p className="text-xs text-slate-500">
                {totals.itemCount} {totals.itemCount === 1 ? 'item' : 'items'} selected
              </p>
            </div>
            {cart.length > 0 && (
              <button
                type="button"
                onClick={handleClearCart}
                className="text-xs font-medium text-rose-600 hover:text-rose-700"
              >
                Clear Cart
              </button>
            )}
          </div>

          <div className="space-y-2 border-b border-slate-200 px-5 py-3">
            <div className="flex items-center justify-between">
              <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Customer
              </label>
              {selectedCustomer && (
                <button
                  type="button"
                  onClick={() => {
                    onSelectCustomer?.(null);
                    setCustomerName('Walk-in Customer');
                    setCustomerSearch('');
                  }}
                  className="text-[11px] font-medium text-indigo-600 hover:text-indigo-700"
                >
                  Reset to Walk-in
                </button>
              )}
            </div>

            {canViewCustomers && (
              <div className="space-y-2">
                <div className="flex gap-2">
                  <div className="relative flex-1">
                    <input
                      type="search"
                      value={customerSearch}
                      onFocus={() => setShowCustomerDropdown(true)}
                      onBlur={() => setTimeout(() => setShowCustomerDropdown(false), 150)}
                      onChange={(e) => {
                        setCustomerSearch(e.target.value);
                        setShowCustomerDropdown(true);
                      }}
                      placeholder="Search customer..."
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-indigo-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    />

                    {showCustomerDropdown && (
                      <div className="absolute right-0 left-0 z-20 mt-1 max-h-48 overflow-y-auto rounded-xl border border-slate-200 bg-white shadow-lg">
                        {customerMatches.map((cust) => (
                          <button
                            key={cust.id}
                            type="button"
                            onMouseDown={(e) => {
                              e.preventDefault();
                              onSelectCustomer?.(cust);
                              setCustomerName(cust.name);
                              setCustomerPhone(cust.phone || '');
                              setCustomerSearch('');
                              setShowCustomerDropdown(false);
                            }}
                            className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-xs last:border-b-0 hover:bg-indigo-50"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">
                                {cust.name}{' '}
                                <span className="ml-1 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                                  {cust.demandTier}
                                </span>
                              </p>
                              <p className="text-[11px] text-slate-500">{cust.email}</p>
                            </div>
                            <span className="font-mono text-[10px] text-slate-500">
                              {cust.phone}
                            </span>
                          </button>
                        ))}
                        {customerMatches.length === 0 && (
                          <p className="px-3 py-2.5 text-xs text-slate-500">
                            No matching customers found.
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <select
                    aria-label="Filter Customers by Demand"
                    value={customerDemandFilter}
                    onChange={(e) => {
                      setCustomerDemandFilter(e.target.value);
                      setShowCustomerDropdown(true);
                    }}
                    className="rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-700 focus:border-indigo-500 focus:outline-none"
                  >
                    <option value="all">All Demand</option>
                    <option value="high">High Demand</option>
                    <option value="growing">Growing</option>
                    <option value="new">New</option>
                  </select>
                </div>
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <input
                type="text"
                value={customerName}
                onChange={(e) => {
                  setCustomerName(e.target.value);
                  if (selectedCustomer && e.target.value !== selectedCustomer.name) {
                    onSelectCustomer?.(null);
                  }
                }}
                placeholder="Customer Name"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
              <input
                type="tel"
                value={customerPhone}
                onChange={(e) => setCustomerPhone(e.target.value)}
                placeholder="+91 98765 43210 (Opt.)"
                className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>
            {selectedCustomer && (
              <p className="text-[11px] font-medium text-emerald-700">
                Linked to account: {selectedCustomer.email}
              </p>
            )}
          </div>

          <div className="max-h-72 divide-y divide-slate-100 overflow-y-auto px-5">
            {cart.map((item) => (
              <div key={item.productId} className="flex items-center justify-between gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.name}</p>
                  <p className="text-xs text-slate-500">
                    {formatCurrency(item.price)} each
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => updateCartQuantity(item.productId, item.quantity - 1)}
                    className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-100"
                  >
                    −
                  </button>
                  <span className="w-7 text-center text-sm font-semibold text-slate-900">
                    {item.quantity}
                  </span>
                  <button
                    type="button"
                    onClick={() => updateCartQuantity(item.productId, item.quantity + 1)}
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
                    onClick={() => updateCartQuantity(item.productId, 0)}
                    className="text-[11px] text-rose-500 hover:text-rose-700"
                  >
                    Remove
                  </button>
                </div>
              </div>
            ))}

            {cart.length === 0 && (
              <div className="py-10 text-center text-sm text-slate-400">
                Click products on the left or scan a SKU to start billing.
              </div>
            )}
          </div>

          <div className="space-y-3 border-t border-slate-200 bg-slate-50/70 p-5">
            {/* Discount & Tax Controls (Permission-Controlled) */}
            {(canDiscount || canOverrideTax) && (
              <div className="grid grid-cols-2 gap-3">
                {canDiscount && (
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                      Discount {!canUnlimitedDiscount && <span className="text-[10px] text-amber-600">(≤10% self / PIN &gt;10%)</span>}
                    </label>
                    <div className="mt-1 flex overflow-hidden rounded-lg border border-slate-300 bg-white">
                      <select
                        value={discountType}
                        onChange={(e) => setDiscountType(e.target.value)}
                        className="border-r border-slate-300 bg-slate-50 px-2 py-1.5 text-xs font-medium text-slate-700 focus:outline-none"
                      >
                        <option value="percent">%</option>
                        <option value="fixed">₹</option>
                      </select>
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="0"
                        value={discountValue}
                        onChange={(e) => setDiscountValue(e.target.value)}
                        className="w-full px-2.5 py-1.5 text-sm focus:outline-none"
                      />
                    </div>
                  </div>
                )}

                {canOverrideTax && (
                  <div>
                    <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                      Tax (%)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.1"
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm focus:border-indigo-500 focus:outline-none"
                    />
                  </div>
                )}
              </div>
            )}

            {/* Totals Breakdown */}
            <div className="space-y-1.5 border-t border-slate-200 pt-3 text-sm">
              <div className="flex justify-between text-slate-600">
                <span>Subtotal</span>
                <span>{formatCurrency(totals.subtotal)}</span>
              </div>
              {totals.discountAmount > 0 && (
                <div className="flex justify-between text-emerald-700">
                  <span>Discount</span>
                  <span>-{formatCurrency(totals.discountAmount)}</span>
                </div>
              )}
              <div className="flex justify-between text-slate-600">
                <span>Tax ({totals.numericTaxRate}%)</span>
                <span>{formatCurrency(totals.taxAmount)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold text-slate-900">
                <span>Total</span>
                <span>{formatCurrency(totals.grandTotal)}</span>
              </div>
            </div>

            {/* Payment Method */}
            <div>
              <label className="block text-[11px] font-medium uppercase tracking-wider text-slate-500">
                Payment Method
              </label>
              <div className="mt-1.5 grid grid-cols-3 gap-2">
                {allowedMethods.map((method) => (
                  <button
                    key={method}
                    type="button"
                    onClick={() => setPaymentMethod(method)}
                    className={`rounded-lg border px-2 py-2 text-xs font-medium transition ${
                      paymentMethod === method
                        ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                        : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {method === 'Card' ? 'Card POS' : method === 'UPI' ? 'UPI QR/ID' : 'Cash'}
                  </button>
                ))}
              </div>
            </div>

            {paymentMethod === 'Cash' && (
              <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-medium text-slate-600">Quick Cash Entry</label>
                  <button
                    type="button"
                    onClick={() => setCashReceived(totals.grandTotal.toFixed(2))}
                    className="rounded-md bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700 hover:bg-slate-200"
                  >
                    Exact ({formatCurrency(totals.grandTotal)})
                  </button>
                </div>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  placeholder="0.00"
                  value={cashReceived}
                  onChange={(e) => setCashReceived(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium focus:border-indigo-500 focus:outline-none"
                />
                <div className="flex justify-between text-xs font-medium">
                  <span className="text-slate-500">Change Due</span>
                  <span
                    className={
                      totals.numericCash >= totals.grandTotal
                        ? 'text-emerald-700'
                        : 'text-slate-400'
                    }
                  >
                    {formatCurrency(totals.changeDue)}
                  </span>
                </div>
              </div>
            )}

            <div className="flex gap-2">
              {canHoldBills && (
                <button
                  type="button"
                  disabled={cart.length === 0}
                  onClick={handleHoldCurrentBill}
                  className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-3 text-xs font-semibold text-amber-800 transition hover:bg-amber-100 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Hold Bill
                </button>
              )}
              <button
                type="button"
                disabled={cart.length === 0 || allowedMethods.length === 0}
                onClick={handleCheckout}
                className="flex-1 rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
              >
                Generate &amp; Print Bill ({formatCurrency(totals.grandTotal)})
              </button>
            </div>
          </div>
        </div>
      </div>

      <AdminPinModal
        isOpen={showPinModal}
        discountLabel={formatCurrency(totals.discountAmount)}
        onVerified={(verifiedPin) => {
          setShowPinModal(false);
          proceedToPaymentModal(verifiedPin);
        }}
        onCancel={() => setShowPinModal(false)}
      />
    </div>
  );
}
