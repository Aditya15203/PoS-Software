import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, getAuthToken, setAuthToken } from './api/client';
import AdminDashboard from './components/AdminDashboard';
import AuthScreen from './components/AuthScreen';
import CustomerPortal from './components/CustomerPortal';
import CustomersDirectory from './components/CustomersDirectory';
import DailySalesReport from './components/DailySalesReport';
import InventoryManager from './components/InventoryManager';
import ManageStaff from './components/ManageStaff';
import PaymentProcessorModal from './components/PaymentProcessorModal';
import PosTerminal from './components/PosTerminal';
import ReceiptModal from './components/ReceiptModal';
import ShiftModal from './components/ShiftModal';
import StaffReconciliation from './components/StaffReconciliation';
import StoreSettingsPage from './components/StoreSettingsPage';
import TransactionsHistory from './components/TransactionsHistory';
import {
  DEFAULT_STORE_SETTINGS,
  formatCurrency,
  formatDateTime,
  getLocalDateKey,
  hasPermission,
} from './data/initialData';

function getAllowedBasePath(role) {
  if (role === 'admin') return '/admin';
  if (role === 'executive') return '/pos';
  if (role === 'customer') return '/shop';
  return '/';
}

function syncBrowserPathForRole(role) {
  const target = getAllowedBasePath(role);
  if (window.location.pathname !== target) {
    window.history.replaceState(null, '', target);
  }
}

export default function App() {
  const [bootstrapping, setBootstrapping] = useState(true);
  const [apiError, setApiError] = useState('');
  const [currentUser, setCurrentUser] = useState(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [products, setProducts] = useState([]);
  const [sales, setSales] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [heldBills, setHeldBills] = useState([]);
  const [currentShift, setCurrentShift] = useState(null);
  const [shiftModalMode, setShiftModalMode] = useState(null); // null | 'open' | 'summary'
  const [paymentCapabilities, setPaymentCapabilities] = useState(null);
  const [storeSettings, setStoreSettings] = useState(DEFAULT_STORE_SETTINGS);
  const [licenseStatus, setLicenseStatus] = useState(null);
  const [lockRenewalKey, setLockRenewalKey] = useState('');
  const [lockRenewing, setLockRenewing] = useState(false);

  const [activeReceipt, setActiveReceipt] = useState(null);
  const [selectedCustomer, setSelectedCustomer] = useState(null);

  const [paymentModalState, setPaymentModalState] = useState({
    isOpen: false,
    orderRequest: null,
    onSuccessReset: null,
  });

  const isAdmin = currentUser?.role === 'admin';
  const isExecutive = currentUser?.role === 'executive';

  const loadWorkspaceData = useCallback(async (user) => {
    const canViewAllSales = hasPermission(user, 'sales:view_all');
    const isStaff = user.role === 'executive';

    const requests = [
      api.getSettings(),
      api.getProducts(),
      canViewAllSales
        ? api.getAllSales()
        : isStaff
        ? api.getShiftSales()
        : api.getMySales(),
      api.getTransactions(),
      api.getPaymentCapabilities(),
    ];

    if (hasPermission(user, 'pos:hold')) {
      requests.push(api.getHeldBills());
    } else {
      requests.push(Promise.resolve({ heldBills: [] }));
    }

    if (user.role === 'executive') {
      requests.push(api.getCurrentShift());
    } else {
      requests.push(Promise.resolve({ shift: null }));
    }

    const [
      { settings, license },
      { products: fetchedProducts },
      salesRes,
      txnRes,
      capRes,
      heldRes,
      shiftRes,
    ] = await Promise.all(requests);

    setStoreSettings(settings);
    if (license) setLicenseStatus(license);
    setProducts(fetchedProducts);
    setSales(salesRes.sales || []);
    setTransactions(txnRes.transactions || []);
    setPaymentCapabilities(capRes.capabilities || null);
    setHeldBills(heldRes.heldBills || []);
    setCurrentShift(shiftRes.shift || null);

    if (user.role === 'executive' && !shiftRes.shift) {
      setShiftModalMode('open');
    } else {
      setShiftModalMode(null);
    }
  }, []);

  // Enforce role-based URL route (/admin, /pos, /shop) even if URL is manually changed
  useEffect(() => {
    if (!currentUser) return undefined;
    syncBrowserPathForRole(currentUser.role);

    const handlePopState = () => {
      syncBrowserPathForRole(currentUser.role);
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [currentUser]);

  useEffect(() => {
    let active = true;

    async function bootstrap() {
      try {
        const { settings, license } = await api.getSettings();
        if (!active) return;
        setStoreSettings(settings);
        if (license) setLicenseStatus(license);

        const token = getAuthToken();
        if (token) {
          const { user } = await api.me();
          if (!active) return;
          setCurrentUser(user);
          syncBrowserPathForRole(user.role);
          setActiveTab(
            user.role === 'admin'
              ? 'dashboard'
              : user.role === 'executive'
              ? 'pos'
              : 'shop'
          );
          await loadWorkspaceData(user);
        }
      } catch (err) {
        if (!active) return;
        if (err.status === 401 || err.status === 403) {
          setAuthToken(null);
          setCurrentUser(null);
        } else {
          setApiError(err.message || 'Unable to connect to the POS system.');
        }
      } finally {
        if (active) setBootstrapping(false);
      }
    }

    bootstrap();
    return () => {
      active = false;
    };
  }, [loadWorkspaceData]);

  const navItems = useMemo(() => {
    if (!currentUser) return [];
    const items = [];
    if (isAdmin) {
      items.push({ id: 'dashboard', label: 'Admin Dashboard' });
      if (hasPermission(currentUser, 'pos:bill')) {
        items.push({ id: 'pos', label: 'POS Billing' });
      }
      if (
        hasPermission(currentUser, 'inventory:view') ||
        hasPermission(currentUser, 'inventory:manage')
      ) {
        items.push({ id: 'inventory', label: 'Inventory & Products' });
      }
      if (hasPermission(currentUser, 'sales:view_all')) {
        items.push({ id: 'sales', label: 'All Bills & Returns' });
        items.push({ id: 'reconciliation', label: 'Staff Reconciliation' });
      }
      if (hasPermission(currentUser, 'staff:manage')) {
        items.push({ id: 'staff', label: 'Manage Staff' });
      }
      if (hasPermission(currentUser, 'customers:view')) {
        items.push({ id: 'customers', label: 'Customers' });
      }
      if (hasPermission(currentUser, 'transactions:view_all')) {
        items.push({ id: 'transactions', label: 'Payment Transactions' });
      }
      if (hasPermission(currentUser, 'settings:manage')) {
        items.push({ id: 'settings', label: 'Store & Security Settings' });
      }
    } else if (isExecutive) {
      if (hasPermission(currentUser, 'pos:bill')) {
        items.push({ id: 'pos', label: 'POS Billing' });
      }
      items.push({ id: 'shift-bills', label: 'My Shift Bills' });
    } else {
      if (hasPermission(currentUser, 'shop:browse')) {
        items.push({ id: 'shop', label: 'Shop & Checkout' });
      }
      if (hasPermission(currentUser, 'orders:view_own')) {
        items.push({ id: 'orders', label: 'My Orders & Bills' });
      }
      if (hasPermission(currentUser, 'transactions:view_own')) {
        items.push({ id: 'transactions', label: 'My Transactions' });
      }
    }
    return items;
  }, [currentUser, isAdmin, isExecutive]);

  const headerMetrics = useMemo(() => {
    const todayKey = getLocalDateKey();
    const todaySales = sales.filter(
      (sale) => sale.status !== 'Voided' && getLocalDateKey(sale.createdAt) === todayKey
    );
    const todayRevenue = todaySales.reduce(
      (sum, s) => sum + Math.max(0, s.total - (s.returnedAmount || 0)),
      0
    );
    const stockAlertCount = products.filter(
      (p) => p.stock <= (p.lowStockThreshold ?? 5)
    ).length;

    return {
      todayRevenue,
      todayBills: todaySales.length,
      stockAlertCount,
    };
  }, [sales, products]);

  async function handleLogin(email, password) {
    setApiError('');
    const { token, user } = await api.login(email, password);
    setAuthToken(token);
    setCurrentUser(user);
    setActiveReceipt(null);
    syncBrowserPathForRole(user.role);
    setActiveTab(
      user.role === 'admin'
        ? 'dashboard'
        : user.role === 'executive'
        ? 'pos'
        : 'shop'
    );
    await loadWorkspaceData(user);
  }

  async function handleRegister(payload) {
    setApiError('');
    const { token, user } = await api.register(payload);
    setAuthToken(token);
    setCurrentUser(user);
    setActiveReceipt(null);
    syncBrowserPathForRole(user.role);
    setActiveTab('shop');
    await loadWorkspaceData(user);
  }

  async function handleSignOut() {
    try {
      await api.logout();
    } catch {
      // Ignore logout transport errors
    }
    setAuthToken(null);
    setCurrentUser(null);
    setProducts([]);
    setSales([]);
    setTransactions([]);
    setHeldBills([]);
    setCurrentShift(null);
    setShiftModalMode(null);
    setSelectedCustomer(null);
    setActiveReceipt(null);
    setPaymentModalState({ isOpen: false, orderRequest: null, onSuccessReset: null });
    window.history.replaceState(null, '', '/');
  }

  async function handleOpenShift(openingCash) {
    const res = await api.openShift(openingCash);
    setCurrentShift(res.shift);
    setShiftModalMode(null);
  }

  async function handleShowShiftSummary() {
    setApiError('');
    try {
      const res = await api.getCurrentShift();
      if (res.shift) {
        setCurrentShift(res.shift);
        setShiftModalMode('summary');
      } else {
        setShiftModalMode('open');
      }
    } catch (err) {
      setApiError(err.message || 'Unable to load shift summary.');
    }
  }

  async function handleCloseShift(shiftId, closingCash) {
    await api.closeShift(shiftId, closingCash);
    setCurrentShift(null);
    setShiftModalMode(null);
    await handleSignOut();
  }

  async function handleHoldBill(payload) {
    const res = await api.holdBill(payload);
    setHeldBills((prev) => [res.heldBill, ...prev]);
  }

  async function handleDeleteHeldBill(id) {
    await api.deleteHeldBill(id);
    setHeldBills((prev) => prev.filter((b) => b.id !== id));
  }

  function handleOpenPaymentCheckout(orderRequest, onSuccessReset) {
    setPaymentModalState({
      isOpen: true,
      orderRequest,
      onSuccessReset,
    });
  }

  async function handlePaymentSuccess(completedSale) {
    try {
      const requests = [api.getProducts(), api.getTransactions()];
      if (isExecutive) requests.push(api.getCurrentShift());
      const [prodRes, txnRes, shiftRes] = await Promise.all(requests);
      setProducts(prodRes.products || []);
      setTransactions(txnRes.transactions || []);
      if (shiftRes?.shift) setCurrentShift(shiftRes.shift);
    } catch {
      // Fallback to updating sales even if refresh fails
    }

    setSales((prev) => {
      if (prev.some((s) => s.id === completedSale.id)) return prev;
      return [completedSale, ...prev];
    });
    paymentModalState.onSuccessReset?.();
    setPaymentModalState({ isOpen: false, orderRequest: null, onSuccessReset: null });
    setActiveReceipt(completedSale);
  }

  async function handleRefreshTransactionStatus(transactionId) {
    setApiError('');
    try {
      const res = await api.getPaymentStatus(transactionId);
      setTransactions((prev) =>
        prev.map((t) => (t.id === res.transaction.id ? res.transaction : t))
      );
      if (res.sale) {
        const { products: refreshedProducts } = await api.getProducts();
        setProducts(refreshedProducts);
        setSales((prev) =>
          prev.some((s) => s.id === res.sale.id) ? prev : [res.sale, ...prev]
        );
      }
    } catch (err) {
      setApiError(err.message || 'Failed to sync transaction status.');
    }
  }

  async function handleSaveProduct(productData) {
    if (!hasPermission(currentUser, 'inventory:manage')) return;
    setApiError('');
    try {
      if (productData.id) {
        const { product } = await api.updateProduct(productData.id, productData);
        setProducts((prev) =>
          prev.map((item) => (item.id === product.id ? product : item))
        );
      } else {
        const { product } = await api.createProduct(productData);
        setProducts((prev) => [product, ...prev]);
      }
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function handleAdjustStock(productId, delta) {
    if (!hasPermission(currentUser, 'inventory:manage')) return;
    setApiError('');
    try {
      const { product } = await api.adjustStock(productId, delta);
      setProducts((prev) =>
        prev.map((item) => (item.id === product.id ? product : item))
      );
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function handleDeleteProduct(productId) {
    if (!hasPermission(currentUser, 'inventory:manage')) return;
    setApiError('');
    try {
      await api.deleteProduct(productId);
      setProducts((prev) => prev.filter((item) => item.id !== productId));
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function handleVoidSale(saleId) {
    if (!hasPermission(currentUser, 'sales:void')) return;
    setApiError('');
    try {
      const { sale } = await api.voidSale(saleId);
      const [{ products: refreshedProducts }, txnRes] = await Promise.all([
        api.getProducts(),
        api.getTransactions(),
      ]);
      setProducts(refreshedProducts);
      setTransactions(txnRes.transactions || []);
      setSales((prev) => prev.map((s) => (s.id === sale.id ? sale : s)));
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function handleReturnSale(saleId, returnItems) {
    if (!hasPermission(currentUser, 'sales:void')) return;
    setApiError('');
    try {
      const { sale } = await api.returnSale(saleId, returnItems);
      const { products: refreshedProducts } = await api.getProducts();
      setProducts(refreshedProducts);
      setSales((prev) => prev.map((s) => (s.id === sale.id ? sale : s)));
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function handleResetDemoData() {
    if (!hasPermission(currentUser, 'settings:manage')) return;
    setApiError('');
    try {
      const data = await api.resetDemo();
      const txnRes = await api.getTransactions();
      setProducts(data.products);
      setSales(data.sales);
      setTransactions(txnRes.transactions || []);
      setHeldBills([]);
      setStoreSettings(data.settings);
      if (data.license) setLicenseStatus(data.license);
    } catch (err) {
      setApiError(err.message);
    }
  }

  async function handleRenewLicenseFromBanner(event) {
    event.preventDefault();
    if (!hasPermission(currentUser, 'settings:manage')) return;
    setApiError('');
    setLockRenewing(true);
    try {
      const res = await api.renewLicense(lockRenewalKey);
      setLicenseStatus(res.license);
      setLockRenewalKey('');
    } catch (err) {
      setApiError(
        err.message || 'Invalid license key. Please contact support for a valid renewal key.'
      );
    } finally {
      setLockRenewing(false);
    }
  }

  if (bootstrapping) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-slate-50 text-sm font-medium text-slate-600">
        Loading Aditya&apos;s POS...
      </div>
    );
  }

  if (!currentUser) {
    return (
      <>
        {apiError && (
          <div className="bg-rose-600 px-4 py-2 text-center text-xs font-medium text-white">
            {apiError}
          </div>
        )}
        <AuthScreen
          storeName={storeSettings.storeName}
          onLogin={handleLogin}
          onRegister={handleRegister}
        />
      </>
    );
  }

  const resolvedTab = navItems.some((t) => t.id === activeTab)
    ? activeTab
    : navItems[0]?.id || '';
  const activeNavTitle =
    navItems.find((t) => t.id === resolvedTab)?.label || 'Dashboard';

  const roleBadgeLabel =
    currentUser.role === 'admin'
      ? 'Admin'
      : currentUser.role === 'executive'
      ? 'Staff'
      : 'Customer';

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      {/* Mobile Sidebar Backdrop */}
      {mobileMenuOpen && (
        <div
          onClick={() => setMobileMenuOpen(false)}
          className="fixed inset-0 z-30 bg-slate-900/50 lg:hidden print:hidden"
        />
      )}

      {/* Consistent Role-Based Sidebar Navigation */}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col border-r border-slate-200 bg-slate-900 text-white transition-transform lg:static lg:translate-x-0 print:hidden ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
        }`}
      >
        <div className="border-b border-slate-800 px-5 py-5">
          <div className="flex items-center justify-between gap-2">
            <h1 className="truncate text-lg font-bold tracking-tight text-white">
              {storeSettings.storeName}
            </h1>
            <span
              className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                isAdmin
                  ? 'bg-indigo-500/20 text-indigo-300 ring-1 ring-indigo-400/30'
                  : isExecutive
                  ? 'bg-sky-500/20 text-sky-300 ring-1 ring-sky-400/30'
                  : 'bg-emerald-500/20 text-emerald-300 ring-1 ring-emerald-400/30'
              }`}
            >
              {roleBadgeLabel}
            </span>
          </div>
          <p className="mt-1 flex items-center gap-1.5 text-[11px] text-slate-400">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
            Store Online • {getLocalDateKey()}
          </p>
        </div>

        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4">
          {navItems.map((item) => {
            const isActive = resolvedTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveTab(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-2.5 text-left text-sm font-medium transition ${
                  isActive
                    ? isAdmin || isExecutive
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-emerald-600 text-white shadow-sm'
                    : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                }`}
              >
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="border-t border-slate-800 p-4">
          <div className="mb-3 rounded-xl bg-slate-800/80 p-3">
            <p className="truncate text-sm font-semibold text-white">{currentUser.name}</p>
            <p className="truncate text-[11px] text-slate-400">{currentUser.email}</p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            className="w-full rounded-xl border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
          >
            Sign Out
          </button>
        </div>
      </aside>

      {/* Main Content Workspace */}
      <div className="flex min-w-0 flex-1 flex-col print:block">
        <header className="border-b border-slate-200 bg-white px-6 py-4 print:hidden">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setMobileMenuOpen(true)}
                className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 lg:hidden"
              >
                Menu
              </button>
              <div>
                <h2 className="text-lg font-bold text-slate-900">{activeNavTitle}</h2>
                <p className="text-xs text-slate-500">
                  {isAdmin
                    ? 'Store Manager Dashboard'
                    : isExecutive
                    ? 'Billing Counter Register'
                    : 'Customer Self-Service & Order Portal'}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              {isAdmin && hasPermission(currentUser, 'sales:view_all') && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50 px-3.5 py-2">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600">
                    Today&apos;s Sales
                  </p>
                  <p className="text-sm font-bold text-indigo-950">
                    {formatCurrency(headerMetrics.todayRevenue)}{' '}
                    <span className="text-xs font-medium text-indigo-700">
                      ({headerMetrics.todayBills} bills)
                    </span>
                  </p>
                </div>
              )}

              {isAdmin && hasPermission(currentUser, 'inventory:view') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className={`rounded-xl border px-3.5 py-2 text-left transition ${
                    headerMetrics.stockAlertCount > 0
                      ? 'border-amber-200 bg-amber-50 hover:bg-amber-100/70'
                      : 'border-emerald-200 bg-emerald-50'
                  }`}
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-600">
                    Inventory Alerts
                  </p>
                  <p className="text-sm font-bold text-slate-900">
                    {headerMetrics.stockAlertCount}{' '}
                    <span className="text-xs font-medium text-slate-600">low / out</span>
                  </p>
                </button>
              )}

              {isExecutive && (
                <button
                  type="button"
                  onClick={handleShowShiftSummary}
                  className="rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 transition hover:bg-indigo-100"
                >
                  My Shift / Close Register
                </button>
              )}

              {!isAdmin && !isExecutive && hasPermission(currentUser, 'orders:view_own') && (
                <button
                  type="button"
                  onClick={() => setActiveTab('orders')}
                  className="rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-left transition hover:bg-emerald-100/70"
                >
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-700">
                    My Orders
                  </p>
                  <p className="text-sm font-bold text-emerald-950">
                    {sales.filter((s) => s.status !== 'Voided').length} placed
                  </p>
                </button>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 p-6 print:hidden">
          {licenseStatus?.isExpiringSoon && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
              <span>
                <strong>Subscription Warning:</strong> Your POS license expires in{' '}
                <strong>{licenseStatus.daysRemaining}</strong> day(s) ({licenseStatus.licenseExpiry}).
              </span>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => setActiveTab('settings')}
                  className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                >
                  Renew License
                </button>
              )}
            </div>
          )}

          {apiError && (
            <div className="mb-4 flex items-center justify-between rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              <span>{apiError}</span>
              <button
                type="button"
                onClick={() => setApiError('')}
                className="text-xs font-semibold underline"
              >
                Dismiss
              </button>
            </div>
          )}

          {isAdmin ? (
            <>
              {resolvedTab === 'dashboard' && (
                <AdminDashboard
                  products={products}
                  sales={sales}
                  onNavigate={(tab) => setActiveTab(tab)}
                />
              )}

              {resolvedTab === 'pos' && hasPermission(currentUser, 'pos:bill') && (
                licenseStatus?.isExpired ? (
                  <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
                    <span className="inline-flex rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
                      License Expired ({licenseStatus.licenseExpiry})
                    </span>
                    <h3 className="mt-3 text-lg font-bold text-slate-900">
                      New Bill Creation Locked
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      All existing sales, inventory, and store records remain safe. Enter a renewal license key below to unlock billing immediately.
                    </p>
                    <form onSubmit={handleRenewLicenseFromBanner} className="mt-5 flex gap-2">
                      <input
                        type="text"
                        value={lockRenewalKey}
                        onChange={(e) => setLockRenewalKey(e.target.value)}
                        placeholder="Enter Renewal License Key"
                        required
                        className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm uppercase focus:border-indigo-500 focus:outline-none"
                      />
                      <button
                        type="submit"
                        disabled={lockRenewing}
                        className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                      >
                        {lockRenewing ? 'Renewing...' : 'Activate'}
                      </button>
                    </form>
                  </div>
                ) : (
                  <PosTerminal
                    currentUser={currentUser}
                    products={products}
                    defaultTaxRate={storeSettings.defaultTaxRate}
                    selectedCustomer={selectedCustomer}
                    onSelectCustomer={setSelectedCustomer}
                    heldBills={heldBills}
                    onHoldBill={handleHoldBill}
                    onDeleteHeldBill={handleDeleteHeldBill}
                    onOpenPaymentCheckout={handleOpenPaymentCheckout}
                    onGoToInventory={() => setActiveTab('inventory')}
                  />
                )
              )}

              {resolvedTab === 'inventory' &&
                (hasPermission(currentUser, 'inventory:view') ||
                  hasPermission(currentUser, 'inventory:manage')) && (
                  <InventoryManager
                    products={products}
                    onSaveProduct={handleSaveProduct}
                    onAdjustStock={handleAdjustStock}
                    onDeleteProduct={handleDeleteProduct}
                  />
                )}

              {resolvedTab === 'sales' &&
                hasPermission(currentUser, 'sales:view_all') && (
                  <DailySalesReport
                    sales={sales}
                    onViewReceipt={(sale) => setActiveReceipt(sale)}
                    onVoidSale={handleVoidSale}
                    onReturnSale={handleReturnSale}
                  />
                )}

              {resolvedTab === 'reconciliation' &&
                hasPermission(currentUser, 'sales:view_all') && <StaffReconciliation />}

              {resolvedTab === 'staff' &&
                hasPermission(currentUser, 'staff:manage') && <ManageStaff />}

              {resolvedTab === 'customers' &&
                hasPermission(currentUser, 'customers:view') && (
                  <CustomersDirectory
                    canManageCustomers={hasPermission(currentUser, 'customers:manage')}
                    canSelectForBilling={hasPermission(currentUser, 'pos:bill')}
                    onSelectForBilling={(customer) => {
                      setSelectedCustomer(customer);
                      setActiveTab('pos');
                    }}
                  />
                )}

              {resolvedTab === 'transactions' &&
                hasPermission(currentUser, 'transactions:view_all') && (
                  <TransactionsHistory
                    transactions={transactions}
                    isAdmin={true}
                    onRefreshStatus={handleRefreshTransactionStatus}
                  />
                )}

              {resolvedTab === 'settings' &&
                hasPermission(currentUser, 'settings:manage') && (
                  <StoreSettingsPage
                    storeSettings={storeSettings}
                    license={licenseStatus}
                    onSettingsUpdated={(updated) => setStoreSettings(updated)}
                    onLicenseUpdated={(updated) => setLicenseStatus(updated)}
                    onCapabilitiesUpdated={(caps) => setPaymentCapabilities(caps)}
                    onResetDemoData={handleResetDemoData}
                  />
                )}
            </>
          ) : isExecutive ? (
            <>
              {resolvedTab === 'pos' && (
                licenseStatus?.isExpired ? (
                  <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
                    <span className="inline-flex rounded-full bg-rose-100 px-3 py-1 text-xs font-semibold text-rose-700">
                      Subscription Expired ({licenseStatus.licenseExpiry})
                    </span>
                    <h3 className="mt-3 text-lg font-bold text-slate-900">
                      POS Billing Temporarily Locked
                    </h3>
                    <p className="mt-1 text-sm text-slate-600">
                      Please ask your Store Admin to enter a renewal license key in Store &amp; Security Settings.
                    </p>
                  </div>
                ) : (
                  <PosTerminal
                    currentUser={currentUser}
                    products={products}
                    defaultTaxRate={storeSettings.defaultTaxRate}
                    selectedCustomer={selectedCustomer}
                    onSelectCustomer={setSelectedCustomer}
                    heldBills={heldBills}
                    onHoldBill={handleHoldBill}
                    onDeleteHeldBill={handleDeleteHeldBill}
                    onOpenPaymentCheckout={handleOpenPaymentCheckout}
                    onGoToInventory={() => {}}
                  />
                )
              )}

              {resolvedTab === 'shift-bills' && (
                <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
                    <div>
                      <h3 className="text-base font-semibold text-slate-900">
                        My Bills ({sales.length})
                      </h3>
                      <p className="text-xs text-slate-500">
                        Showing only bills generated under your counter login ({currentUser.name}).
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleShowShiftSummary}
                      className="rounded-xl bg-indigo-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                    >
                      View Shift Summary
                    </button>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
                        <tr>
                          <th className="px-5 py-3">Invoice #</th>
                          <th className="px-5 py-3">Time</th>
                          <th className="px-5 py-3">Customer</th>
                          <th className="px-5 py-3">Payment</th>
                          <th className="px-5 py-3">Status</th>
                          <th className="px-5 py-3 text-right">Total</th>
                          <th className="px-5 py-3 text-right">Receipt</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {sales.map((sale) => (
                          <tr key={sale.id} className="hover:bg-slate-50">
                            <td className="px-5 py-3 font-mono text-xs font-semibold text-slate-900">
                              {sale.invoiceNumber}
                            </td>
                            <td className="px-5 py-3 text-xs text-slate-600">
                              {formatDateTime(sale.createdAt)}
                            </td>
                            <td className="px-5 py-3 font-medium text-slate-900">
                              {sale.customerName}
                            </td>
                            <td className="px-5 py-3 text-slate-600">{sale.paymentMethod}</td>
                            <td className="px-5 py-3">
                              <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                                {sale.status}
                              </span>
                            </td>
                            <td className="px-5 py-3 text-right font-semibold text-slate-900">
                              {formatCurrency(sale.total)}
                            </td>
                            <td className="px-5 py-3 text-right">
                              <button
                                type="button"
                                onClick={() => setActiveReceipt(sale)}
                                className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100"
                              >
                                Print Bill
                              </button>
                            </td>
                          </tr>
                        ))}
                        {sales.length === 0 && (
                          <tr>
                            <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                              No bills generated yet in your counter session.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </section>
              )}
            </>
          ) : (
            <>
              {resolvedTab === 'shop' && licenseStatus?.isExpired ? (
                <div className="mx-auto max-w-lg rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm">
                  <h3 className="text-lg font-bold text-slate-900">
                    Store Checkout Temporarily Unavailable
                  </h3>
                  <p className="mt-1 text-sm text-slate-600">
                    New order checkout is paused while store licensing is being renewed. You can still view your existing orders and bills.
                  </p>
                </div>
              ) : (
                (resolvedTab === 'shop' || resolvedTab === 'orders') && (
                  <CustomerPortal
                    activeView={resolvedTab}
                    currentUser={currentUser}
                    products={products}
                    customerSales={sales}
                    defaultTaxRate={storeSettings.defaultTaxRate}
                    onOpenPaymentCheckout={handleOpenPaymentCheckout}
                    onViewReceipt={(sale) => setActiveReceipt(sale)}
                  />
                )
              )}

              {resolvedTab === 'transactions' &&
                hasPermission(currentUser, 'transactions:view_own') && (
                  <TransactionsHistory
                    transactions={transactions}
                    isAdmin={false}
                    onRefreshStatus={handleRefreshTransactionStatus}
                  />
                )}
            </>
          )}
        </main>
      </div>

      {/* Billing Staff Start Shift / Close Register Modal */}
      {isExecutive && shiftModalMode && (
        <ShiftModal
          mode={shiftModalMode}
          shift={currentShift}
          staffName={currentUser.name}
          onOpenShift={handleOpenShift}
          onCloseShift={handleCloseShift}
          onCloseModal={() => setShiftModalMode(null)}
          onSignOut={handleSignOut}
        />
      )}

      {/* Unified Payment Processing Modal */}
      <PaymentProcessorModal
        isOpen={paymentModalState.isOpen}
        orderRequest={paymentModalState.orderRequest}
        currentUser={currentUser}
        storeName={storeSettings.storeName}
        capabilities={paymentCapabilities}
        onClose={() =>
          setPaymentModalState({ isOpen: false, orderRequest: null, onSuccessReset: null })
        }
        onPaymentSuccess={handlePaymentSuccess}
      />

      {/* Printable Receipt Modal */}
      <ReceiptModal
        sale={activeReceipt}
        storeSettings={storeSettings}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
}
