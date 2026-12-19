import { useEffect, useState } from 'react';
import { api } from '../api/client';
import {
  formatIndianPhone,
  getLocalDateKey,
  isValidIndianPhone,
} from '../data/initialData';
import { exportSalesToCsv } from '../utils/csvExport';

const SETTINGS_TABS = [
  { id: 'store', label: 'Store & Receipt Details' },
  { id: 'gateway', label: 'Payment Gateway (Razorpay)' },
  { id: 'security', label: 'Admin Security' },
  { id: 'backup', label: 'Store Backup & License' },
];

export default function StoreSettingsPage({
  storeSettings,
  license,
  onSettingsUpdated,
  onLicenseUpdated,
  onCapabilitiesUpdated,
  onResetDemoData,
}) {
  const [subTab, setSubTab] = useState('store');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  // Store & Receipt Details
  const [storeName, setStoreName] = useState('');
  const [storeAddress, setStoreAddress] = useState('');
  const [storePhone, setStorePhone] = useState('');
  const [gstNumber, setGstNumber] = useState('');
  const [defaultTaxRate, setDefaultTaxRate] = useState('5');
  const [receiptFooter, setReceiptFooter] = useState('');

  // Payment Gateway (Razorpay)
  const [razorpayKeyId, setRazorpayKeyId] = useState('');
  const [razorpayKeySecret, setRazorpayKeySecret] = useState('');
  const [showSecret, setShowSecret] = useState(false);
  const [hasEnvFallback, setHasEnvFallback] = useState(false);
  const [usingDbRazorpay, setUsingDbRazorpay] = useState(false);

  // Admin Security (Password & PIN)
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [newPin, setNewPin] = useState('');

  // Store Backup & License
  const [renewalKey, setRenewalKey] = useState('');
  const [downloadingBackup, setDownloadingBackup] = useState(false);
  const [downloadingCsv, setDownloadingCsv] = useState(false);

  useEffect(() => {
    let active = true;
    async function loadAdminSettings() {
      setLoading(true);
      try {
        const res = await api.getAdminSettings();
        if (!active) return;
        const s = res.settings;
        setStoreName(s.storeName || '');
        setStoreAddress(s.storeAddress || '');
        setStorePhone(s.storePhone || '');
        setGstNumber(s.gstNumber || '');
        setDefaultTaxRate(String(s.defaultTaxRate ?? 5));
        setReceiptFooter(s.receiptFooter || '');
        setRazorpayKeyId(s.razorpayKeyId || '');
        setRazorpayKeySecret(s.razorpayKeySecret || '');
        setHasEnvFallback(Boolean(s.hasEnvRazorpayFallback));
        setUsingDbRazorpay(Boolean(s.usingDatabaseRazorpay));
      } catch (err) {
        if (active) setError(err.message || 'Failed to load admin settings.');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadAdminSettings();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!storeSettings) return;
    setStoreName(storeSettings.storeName || '');
    setStoreAddress(storeSettings.storeAddress || '');
    setStorePhone(storeSettings.storePhone || '');
    setGstNumber(storeSettings.gstNumber || '');
    setDefaultTaxRate(String(storeSettings.defaultTaxRate ?? 5));
    setReceiptFooter(storeSettings.receiptFooter || '');
  }, [storeSettings]);

  async function handleSaveStoreDetails(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!isValidIndianPhone(storePhone)) {
      setError('Enter a valid 10-digit Indian mobile number (e.g. +91 98765 43210).');
      return;
    }
    setSaving(true);
    try {
      const normalizedPhone = formatIndianPhone(storePhone);
      const res = await api.updateSettings({
        storeName,
        storeAddress,
        storePhone: normalizedPhone,
        gstNumber,
        defaultTaxRate: Math.max(0, Number(defaultTaxRate) || 0),
        receiptFooter,
      });
      onSettingsUpdated?.(res.publicSettings);
      setNotice('Store & receipt settings saved successfully.');
    } catch (err) {
      setError(err.message || 'Failed to save store details.');
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveRazorpay(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await api.updateSettings({
        razorpayKeyId,
        razorpayKeySecret,
      });
      setUsingDbRazorpay(Boolean(res.settings.usingDatabaseRazorpay));
      const capRes = await api.getPaymentCapabilities();
      onCapabilitiesUpdated?.(capRes.capabilities);
      setNotice(
        res.settings.usingDatabaseRazorpay
          ? 'Custom payment keys saved and activated.'
          : 'Custom payment keys cleared; using default payment gateway configuration.'
      );
    } catch (err) {
      setError(err.message || 'Failed to save Razorpay keys.');
    } finally {
      setSaving(false);
    }
  }

  async function handleRevertRazorpayToEnv() {
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await api.updateSettings({
        razorpayKeyId: '',
        razorpayKeySecret: '',
      });
      setRazorpayKeyId('');
      setRazorpayKeySecret('');
      setUsingDbRazorpay(Boolean(res.settings.usingDatabaseRazorpay));
      const capRes = await api.getPaymentCapabilities();
      onCapabilitiesUpdated?.(capRes.capabilities);
      setNotice('Switched back to default payment gateway configuration.');
    } catch (err) {
      setError(err.message || 'Failed to reset Razorpay keys.');
    } finally {
      setSaving(false);
    }
  }

  async function handleChangePassword(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (newPassword.length < 4) {
      setError('New password must be at least 4 characters long.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setError('New password and confirmation do not match.');
      return;
    }
    setSaving(true);
    try {
      await api.changeAdminPassword({ currentPassword, newPassword });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setNotice('Admin password updated successfully.');
    } catch (err) {
      setError(err.message || 'Failed to change Admin password.');
    } finally {
      setSaving(false);
    }
  }

  async function handleUpdatePin(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      await api.updateAdminPin(newPin);
      setNewPin('');
      setNotice('Admin Security PIN updated.');
    } catch (err) {
      setError(err.message || 'Failed to update Admin Security PIN.');
    } finally {
      setSaving(false);
    }
  }

  async function handleDownloadBackup() {
    setError('');
    setNotice('');
    setDownloadingBackup(true);
    try {
      await api.downloadBackup();
      setNotice('Store backup downloaded successfully.');
    } catch (err) {
      setError(err.message || 'Failed to download store backup.');
    } finally {
      setDownloadingBackup(false);
    }
  }

  async function handleDownloadSalesCsv() {
    setError('');
    setNotice('');
    setDownloadingCsv(true);
    try {
      const res = await api.getAllSales();
      const { filename, count } = exportSalesToCsv(
        res.sales || [],
        getLocalDateKey()
      );
      setNotice(`Exported ${count} bill(s) to ${filename}.`);
    } catch (err) {
      setError(err.message || 'Failed to export sales report.');
    } finally {
      setDownloadingCsv(false);
    }
  }

  async function handleRenewLicense(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setSaving(true);
    try {
      const res = await api.renewLicense(renewalKey);
      onLicenseUpdated?.(res.license);
      setRenewalKey('');
      setNotice(`License renewed! New expiry: ${res.license.licenseExpiry}.`);
    } catch (err) {
      setError(
        err.message || 'Invalid license key. Please contact support for a valid renewal key.'
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-500">
        Loading Store &amp; Security Settings...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Section Tabs */}
      <div className="flex flex-wrap gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-xs">
        {SETTINGS_TABS.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => {
              setSubTab(tab.id);
              setError('');
              setNotice('');
            }}
            className={`rounded-xl px-4 py-2 text-xs font-semibold transition ${
              subTab === tab.id
                ? 'bg-indigo-600 text-white shadow-xs'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-medium text-emerald-700">
          {notice}
        </div>
      )}

      {/* 1. Store & Receipt Details */}
      {subTab === 'store' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <h3 className="text-base font-bold text-slate-900">Store &amp; Receipt Details</h3>
          <p className="mt-1 text-xs text-slate-500">
            These details are printed on every customer bill and receipt.
          </p>

          <form onSubmit={handleSaveStoreDetails} className="mt-5 grid gap-4 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-700">Store Name *</label>
              <input
                type="text"
                value={storeName}
                onChange={(e) => setStoreName(e.target.value)}
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Phone Number</label>
              <input
                type="tel"
                value={storePhone}
                onChange={(e) => setStorePhone(e.target.value)}
                placeholder="+91 98765 43210"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Store Address</label>
              <input
                type="text"
                value={storeAddress}
                onChange={(e) => setStoreAddress(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">GST Number (GSTIN)</label>
              <input
                type="text"
                value={gstNumber}
                onChange={(e) => setGstNumber(e.target.value)}
                placeholder="e.g. 27AABCU9603R1ZM"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm uppercase focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Default Tax Rate (%)</label>
              <input
                type="number"
                min="0"
                step="0.1"
                value={defaultTaxRate}
                onChange={(e) => setDefaultTaxRate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700">Receipt Footer Message</label>
              <textarea
                rows={2}
                value={receiptFooter}
                onChange={(e) => setReceiptFooter(e.target.value)}
                placeholder="Thank you for shopping with us! Visit again."
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 sm:col-span-2">
              <button
                type="button"
                onClick={onResetDemoData}
                className="rounded-xl border border-rose-200 px-4 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              >
                Reset Sample Store Data
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Store & Receipt Settings'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 2. Payment Gateway (Razorpay) */}
      {subTab === 'gateway' && (
        <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-base font-bold text-slate-900">
                Online Payment Gateway Settings
              </h3>
              <p className="mt-1 text-xs text-slate-500">
                Enter your Razorpay credentials to accept online UPI and Card payments, or switch between Test and Live modes anytime.
              </p>
            </div>
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                usingDbRazorpay
                  ? 'bg-indigo-100 text-indigo-700'
                  : hasEnvFallback
                  ? 'bg-emerald-100 text-emerald-700'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {usingDbRazorpay
                ? 'Active: Custom Store Keys'
                : hasEnvFallback
                ? 'Active: Default Store Keys'
                : 'Not Configured'}
            </span>
          </div>

          <form onSubmit={handleSaveRazorpay} className="mt-5 space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700">Razorpay Key ID</label>
              <input
                type="text"
                value={razorpayKeyId}
                onChange={(e) => setRazorpayKeyId(e.target.value)}
                placeholder="Enter Razorpay Key ID (leave blank for default)"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700">Razorpay Key Secret</label>
              <div className="mt-1 flex gap-2">
                <input
                  type={showSecret ? 'text' : 'password'}
                  value={razorpayKeySecret}
                  onChange={(e) => setRazorpayKeySecret(e.target.value)}
                  placeholder="Enter Razorpay Key Secret (leave blank for default)"
                  className="flex-1 rounded-xl border border-slate-300 px-3.5 py-2.5 font-mono text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
                <button
                  type="button"
                  onClick={() => setShowSecret((prev) => !prev)}
                  className="rounded-xl border border-slate-300 bg-slate-50 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                >
                  {showSecret ? 'Hide' : 'Show'}
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              {usingDbRazorpay && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={handleRevertRazorpayToEnv}
                  className="rounded-xl border border-slate-300 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Clear &amp; Use Default Keys
                </button>
              )}
              <button
                type="submit"
                disabled={saving}
                className="ml-auto rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save Razorpay Keys'}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* 3. Admin Security (Change Password & PIN) */}
      {subTab === 'security' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">Change Admin Password</h3>
            <p className="mt-1 text-xs text-slate-500">
              Update your Store Admin login password.
            </p>

            <form onSubmit={handleChangePassword} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Current Password *
                </label>
                <input
                  type="password"
                  value={currentPassword}
                  onChange={(e) => setCurrentPassword(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  New Password *
                </label>
                <input
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Min 4 characters"
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  Confirm New Password *
                </label>
                <input
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {saving ? 'Updating Password...' : 'Update Admin Password'}
              </button>
            </form>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">Admin Security PIN</h3>
            <p className="mt-1 text-xs text-slate-500">
              Used to authorize staff discounts above 10% at the counter.
            </p>

            <form onSubmit={handleUpdatePin} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-700">
                  New Security PIN (min 4 chars)
                </label>
                <input
                  type="password"
                  value={newPin}
                  onChange={(e) => setNewPin(e.target.value)}
                  placeholder="Enter new PIN"
                  required
                  className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-sm tracking-widest focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                />
              </div>

              <button
                type="submit"
                disabled={saving}
                className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {saving ? 'Saving PIN...' : 'Update Security PIN'}
              </button>
            </form>
          </section>
        </div>
      )}

      {/* 4. Store Backup & License */}
      {subTab === 'backup' && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <h3 className="text-base font-bold text-slate-900">Store Records Backup</h3>
            <p className="mt-1 text-xs text-slate-500">
              Download a safe backup copy of your store records and manage your software subscription license.
            </p>

            <div className="mt-4 space-y-2.5 rounded-xl border border-slate-200 bg-slate-50 p-4 text-xs text-slate-600">
              <p>
                <span className="font-semibold text-slate-800">System Backup (.db):</span> Keep this file stored safely in Google Drive or a USB drive to restore your software if your PC is ever formatted (do not open directly).
              </p>
              <p>
                <span className="font-semibold text-slate-800">Excel Report (.csv):</span> Download to open and view your sales transactions directly in Microsoft Excel or share with your accountant.
              </p>
            </div>

            <div className="mt-5 flex flex-col gap-3 sm:flex-row">
              <button
                type="button"
                disabled={downloadingBackup}
                onClick={handleDownloadBackup}
                className="flex-1 rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
              >
                {downloadingBackup ? 'Preparing Backup...' : 'Download Store Backup'}
              </button>
              <button
                type="button"
                disabled={downloadingCsv}
                onClick={handleDownloadSalesCsv}
                className="flex-1 rounded-xl border border-emerald-600 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-700 transition hover:bg-emerald-100 disabled:opacity-50"
              >
                {downloadingCsv
                  ? 'Exporting CSV...'
                  : 'Download Sales Excel Report (CSV)'}
              </button>
            </div>
          </section>

          <section className="rounded-2xl border border-slate-200 bg-white p-6 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-slate-900">Subscription &amp; License</h3>
              <span
                className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  license?.isExpired
                    ? 'bg-rose-100 text-rose-700'
                    : license?.isExpiringSoon
                    ? 'bg-amber-100 text-amber-800'
                    : 'bg-emerald-100 text-emerald-700'
                }`}
              >
                {license?.isExpired
                  ? 'Expired'
                  : license?.isExpiringSoon
                  ? `Expires in ${license.daysRemaining}d`
                  : `Active (${license?.daysRemaining ?? 365}d left)`}
              </span>
            </div>

            <p className="mt-1 text-xs text-slate-500">
              Active Key: <span className="font-mono font-semibold">{license?.licenseKey || '—'}</span> •
              Valid Until: <span className="font-mono font-semibold">{license?.licenseExpiry || '—'}</span>
            </p>

            <form onSubmit={handleRenewLicense} className="mt-4 space-y-3">
              <label className="block text-xs font-medium text-slate-700">
                Enter Renewal License Key
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={renewalKey}
                  onChange={(e) => setRenewalKey(e.target.value)}
                  placeholder="Enter your renewal key"
                  required
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 font-mono text-sm uppercase focus:border-indigo-500 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-xl bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  {saving ? 'Activating...' : 'Renew Key'}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Need a new renewal key? Contact Aditya&apos;s POS support to extend your subscription.
              </p>
            </form>
          </section>
        </div>
      )}
    </div>
  );
}
