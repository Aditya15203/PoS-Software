import { useCallback, useEffect, useState } from 'react';
import { api } from '../api/client';
import {
  formatDateTime,
  formatIndianPhone,
  isValidIndianPhone,
} from '../data/initialData';

export default function ManageStaff() {
  const [staff, setStaff] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [creating, setCreating] = useState(false);

  const [resetTarget, setResetTarget] = useState(null);
  const [resetPasswordInput, setResetPasswordInput] = useState('');

  const [newAdminPin, setNewAdminPin] = useState('');
  const [pinSaving, setPinSaving] = useState(false);

  const loadStaff = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.getStaff();
      setStaff(res.staff || []);
    } catch (err) {
      setError(err.message || 'Failed to load staff accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadStaff();
  }, [loadStaff]);

  async function handleCreateStaff(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!isValidIndianPhone(phone)) {
      setError('Enter a valid 10-digit Indian mobile number (e.g. +91 98765 43211).');
      return;
    }
    setCreating(true);
    try {
      const res = await api.createStaff({
        name,
        email,
        phone: formatIndianPhone(phone),
        password,
      });
      setName('');
      setEmail('');
      setPhone('');
      setPassword('');
      setNotice(`Created Billing Staff account for ${res.staff.name} (${res.staff.email}).`);
      await loadStaff();
    } catch (err) {
      setError(err.message || 'Could not create staff account.');
    } finally {
      setCreating(false);
    }
  }

  async function handleToggleStatus(member) {
    setError('');
    setNotice('');
    try {
      const res = await api.toggleStaffStatus(member.id, !member.isActive);
      setStaff((prev) =>
        prev.map((s) => (s.id === member.id ? { ...s, isActive: res.staff.isActive } : s))
      );
      setNotice(
        `${member.name} is now ${res.staff.isActive ? 'Active' : 'Deactivated'}.`
      );
    } catch (err) {
      setError(err.message || 'Failed to update staff status.');
    }
  }

  async function handleResetPassword(event) {
    event.preventDefault();
    if (!resetTarget) return;
    setError('');
    setNotice('');
    try {
      await api.resetStaffPassword(resetTarget.id, resetPasswordInput);
      setNotice(`Password reset cleanly for ${resetTarget.name}.`);
      setResetTarget(null);
      setResetPasswordInput('');
    } catch (err) {
      setError(err.message || 'Could not reset password.');
    }
  }

  async function handleUpdateAdminPin(event) {
    event.preventDefault();
    setError('');
    setNotice('');
    setPinSaving(true);
    try {
      await api.updateAdminPin(newAdminPin);
      setNewAdminPin('');
      setNotice('Admin Security PIN updated successfully.');
    } catch (err) {
      setError(err.message || 'Could not update Admin Security PIN.');
    } finally {
      setPinSaving(false);
    }
  }

  return (
    <div className="space-y-6">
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

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Create Billing Staff Account */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-8">
          <h2 className="text-base font-semibold text-slate-900">
            Create Billing Staff (Executive) Account
          </h2>
          <p className="text-xs text-slate-500">
            Billing staff log in through the unified screen and are routed strictly to the POS Billing Terminal.
          </p>

          <form onSubmit={handleCreateStaff} className="mt-4 grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-slate-600">Staff Name *</label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Neha Counter 2"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Email ID *</label>
              <input
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="staff2@freshmart.pos"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Phone (Optional)</label>
              <input
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98765 43211"
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-600">Password *</label>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Min 4 characters"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
            </div>

            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={creating}
                className="rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
              >
                {creating ? 'Creating Staff Login...' : '+ Create Billing Staff Login'}
              </button>
            </div>
          </form>
        </section>

        {/* Admin Security PIN */}
        <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs lg:col-span-4">
          <h2 className="text-base font-semibold text-slate-900">Admin Security PIN</h2>
          <p className="mt-1 text-xs text-slate-500">
            Required when Billing Staff apply discounts above 10%. Default PIN is <span className="font-mono font-semibold">1234</span> until changed.
          </p>

          <form onSubmit={handleUpdateAdminPin} className="mt-4 space-y-3">
            <div>
              <label className="block text-xs font-medium text-slate-600">
                New Security PIN (min 4 chars)
              </label>
              <input
                type="password"
                value={newAdminPin}
                onChange={(e) => setNewAdminPin(e.target.value)}
                placeholder="Enter new PIN"
                required
                className="mt-1 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm tracking-widest focus:border-indigo-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={pinSaving}
              className="w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-slate-800 disabled:opacity-50"
            >
              {pinSaving ? 'Updating PIN...' : 'Update Security PIN'}
            </button>
          </form>
        </section>
      </div>

      {/* Staff Accounts Table */}
      <section className="rounded-2xl border border-slate-200 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-4">
          <h3 className="text-base font-semibold text-slate-900">
            Billing Staff Directory ({staff.length})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs font-semibold uppercase tracking-wider text-slate-500">
              <tr>
                <th className="px-5 py-3">Name</th>
                <th className="px-5 py-3">Email ID</th>
                <th className="px-5 py-3">Phone</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3">Shift</th>
                <th className="px-5 py-3">Created</th>
                <th className="px-5 py-3 text-right">Controls</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {staff.map((member) => (
                <tr key={member.id} className="hover:bg-slate-50">
                  <td className="px-5 py-3.5 font-semibold text-slate-900">{member.name}</td>
                  <td className="px-5 py-3.5 font-mono text-xs text-slate-600">{member.email}</td>
                  <td className="px-5 py-3.5 text-slate-600">
                    {formatIndianPhone(member.phone) || '—'}
                  </td>
                  <td className="px-5 py-3.5">
                    <span
                      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-medium ${
                        member.isActive
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {member.isActive ? 'Active' : 'Deactivated'}
                    </span>
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-600">
                    {member.hasOpenShift ? (
                      <span className="font-semibold text-indigo-700">Open Shift</span>
                    ) : (
                      'Idle'
                    )}
                  </td>
                  <td className="px-5 py-3.5 text-xs text-slate-500">
                    {formatDateTime(member.createdAt)}
                  </td>
                  <td className="px-5 py-3.5 text-right">
                    <div className="inline-flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => handleToggleStatus(member)}
                        className={`rounded-lg border px-2.5 py-1 text-xs font-semibold ${
                          member.isActive
                            ? 'border-rose-200 text-rose-600 hover:bg-rose-50'
                            : 'border-emerald-200 text-emerald-700 hover:bg-emerald-50'
                        }`}
                      >
                        {member.isActive ? 'Deactivate' : 'Activate'}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setResetTarget(member);
                          setResetPasswordInput('');
                        }}
                        className="rounded-lg border border-slate-300 px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-100"
                      >
                        Reset Password
                      </button>
                    </div>
                  </td>
                </tr>
              ))}

              {!loading && staff.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-5 py-10 text-center text-sm text-slate-500">
                    No Billing Staff accounts created yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {resetTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-bold text-slate-900">
              Reset Password for {resetTarget.name}
            </h3>
            <p className="mt-1 text-xs text-slate-500">{resetTarget.email}</p>
            <form onSubmit={handleResetPassword} className="mt-4 space-y-3">
              <input
                type="password"
                value={resetPasswordInput}
                onChange={(e) => setResetPasswordInput(e.target.value)}
                placeholder="New password (min 4 chars)"
                required
                className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm focus:border-indigo-500 focus:outline-none"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setResetTarget(null)}
                  className="flex-1 rounded-xl border border-slate-300 px-3 py-2 text-xs font-semibold text-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="flex-1 rounded-xl bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700"
                >
                  Save Password
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
