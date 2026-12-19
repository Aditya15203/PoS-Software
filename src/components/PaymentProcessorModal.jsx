import { useCallback, useEffect, useMemo, useState } from 'react';
import { api } from '../api/client';
import { formatCurrency, hasPermission, roundCurrency } from '../data/initialData';

const STATUS_BADGE = {
  Pending: 'bg-amber-100 text-amber-800',
  Successful: 'bg-emerald-100 text-emerald-700',
  Failed: 'bg-rose-100 text-rose-700',
  Declined: 'bg-rose-100 text-rose-700',
  Cancelled: 'bg-slate-200 text-slate-700',
};

function createIdempotencyKey() {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

function ensureRazorpayLoaded() {
  if (typeof window !== 'undefined' && window.Razorpay) {
    return Promise.resolve(true);
  }
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]'
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => reject(new Error('Failed to load payment checkout window. Please check your internet connection.')), { once: true });
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => reject(new Error('Failed to load payment checkout window. Please check your internet connection.'));
    document.head.appendChild(script);
  });
}

export default function PaymentProcessorModal({
  isOpen,
  orderRequest,
  currentUser,
  storeName,
  capabilities,
  onClose,
  onPaymentSuccess,
}) {
  const isPosOperator =
    currentUser?.role === 'admin' || currentUser?.role === 'executive';

  const allowedMethods = useMemo(() => {
    const methods = [];
    if (isPosOperator && hasPermission(currentUser, 'payments:cash')) {
      methods.push('Cash');
    }
    if (hasPermission(currentUser, 'payments:upi')) methods.push('UPI');
    if (hasPermission(currentUser, 'payments:card')) methods.push('Card');
    return methods;
  }, [currentUser, isPosOperator]);

  const [selectedMethod, setSelectedMethod] = useState(isPosOperator ? 'Cash' : 'UPI');
  const [cashReceived, setCashReceived] = useState('');
  const [upiMode, setUpiMode] = useState('qr');
  const [upiId, setUpiId] = useState('');
  const [idempotencyKey, setIdempotencyKey] = useState(createIdempotencyKey);
  const [transaction, setTransaction] = useState(null);
  const [completedSale, setCompletedSale] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!isOpen || !orderRequest) return;
    const defaultMethod = isPosOperator ? allowedMethods[0] || 'Cash' : 'UPI';
    setSelectedMethod(
      allowedMethods.includes(orderRequest.preferredMethod)
        ? orderRequest.preferredMethod
        : defaultMethod
    );
    setCashReceived(
      isPosOperator &&
        orderRequest.initialCashReceived !== undefined &&
        orderRequest.initialCashReceived !== ''
        ? String(orderRequest.initialCashReceived)
        : ''
    );
    setUpiMode('qr');
    setUpiId('');
    setIdempotencyKey(createIdempotencyKey());
    setTransaction(null);
    setCompletedSale(null);
    setError('');
  }, [isOpen, orderRequest, allowedMethods, isPosOperator]);

  const totalAmount = orderRequest?.total || 0;
  const numericCash = roundCurrency(cashReceived);
  const changeDue = roundCurrency(Math.max(0, numericCash - totalAmount));

  const checkStatus = useCallback(async () => {
    if (!transaction || transaction.status !== 'Pending') return;
    try {
      const res = await api.getPaymentStatus(transaction.id);
      setTransaction(res.transaction);
      if (res.transaction.status === 'Successful' && res.sale) {
        setCompletedSale(res.sale);
      }
    } catch (err) {
      setError(err.message || 'Unable to verify payment status.');
    }
  }, [transaction]);

  useEffect(() => {
    if (!isOpen || !transaction || transaction.status !== 'Pending') return undefined;
    const timer = setInterval(() => {
      checkStatus();
    }, 3000);
    return () => clearInterval(timer);
  }, [isOpen, transaction, checkStatus]);

  if (!isOpen || !orderRequest) return null;

  async function handleConfirmCash(event) {
    event.preventDefault();
    if (!isPosOperator) return;
    setError('');

    if (numericCash < totalAmount) {
      setError(
        `Cash received (${formatCurrency(numericCash)}) is less than order total (${formatCurrency(totalAmount)}).`
      );
      return;
    }

    setBusy(true);
    try {
      const res = await api.payCash(
        {
          ...orderRequest.payload,
          cashReceived: numericCash,
        },
        idempotencyKey
      );
      setTransaction(res.transaction);
      setCompletedSale(res.sale);
    } catch (err) {
      setError(err.message || 'Cash payment failed.');
    } finally {
      setBusy(false);
    }
  }

  async function handleInitiateUpi(event) {
    event.preventDefault();
    setError('');
    setBusy(true);
    try {
      const res = await api.initiateUpi(
        {
          ...orderRequest.payload,
          upiMode,
          upiId: upiMode === 'vpa' ? upiId.trim() : '',
        },
        idempotencyKey
      );
      setTransaction(res.transaction);
      if (res.sale) {
        setCompletedSale(res.sale);
      }
    } catch (err) {
      setError(err.message || 'Could not initiate UPI payment.');
    } finally {
      setBusy(false);
    }
  }

  async function handlePayWithCard() {
    setError('');
    setBusy(true);
    try {
      const res = await api.initiateCard(orderRequest.payload, idempotencyKey);
      setTransaction(res.transaction);
      if (res.sale) {
        setCompletedSale(res.sale);
        setBusy(false);
        return;
      }

      const loaded = await ensureRazorpayLoaded();
      if (!loaded || !window.Razorpay) {
        throw new Error('Payment checkout window could not be opened in your browser.');
      }

      const txnId = res.transaction.id;
      let finalizedOrClosed = false;

      const rzp = new window.Razorpay({
        key: res.key_id,
        amount: res.amount,
        currency: res.currency,
        name: storeName || "Aditya's POS",
        description: `Order ${res.transaction.orderReference} (${txnId})`,
        order_id: res.order_id,
        prefill: {
          name: res.customer?.name || orderRequest.customerName,
          email: res.customer?.email || currentUser?.email || '',
        },
        config: {
          display: {
            blocks: {
              card: {
                name: 'Pay with Credit or Debit Card',
                instruments: [{ method: 'card' }],
              },
            },
            sequence: ['block.card'],
            preferences: { show_default_blocks: false },
          },
        },
        theme: { color: '#4f46e5' },
        handler: async (rzpResponse) => {
          finalizedOrClosed = true;
          setBusy(true);
          try {
            const verified = await api.verifyCard({
              transactionId: txnId,
              razorpay_order_id: rzpResponse.razorpay_order_id,
              razorpay_payment_id: rzpResponse.razorpay_payment_id,
              razorpay_signature: rzpResponse.razorpay_signature,
            });
            setTransaction(verified.transaction);
            if (verified.sale) {
              setCompletedSale(verified.sale);
            }
          } catch (verifyErr) {
            setError(verifyErr.message || 'Card payment signature verification failed.');
          } finally {
            setBusy(false);
          }
        },
        modal: {
          ondismiss: async () => {
            if (finalizedOrClosed) return;
            try {
              const cancelled = await api.verifyCard({
                transactionId: txnId,
                status: 'Cancelled',
                reason: 'Razorpay card checkout closed before completion.',
              });
              setTransaction(cancelled.transaction);
              setIdempotencyKey(createIdempotencyKey());
            } catch {
              // Ignore dismiss sync errors
            } finally {
              setBusy(false);
            }
          },
        },
      });

      rzp.on('payment.failed', async (failEvt) => {
        finalizedOrClosed = true;
        const reason = failEvt?.error?.description || 'Card payment declined.';
        setError(reason);
        try {
          const declined = await api.verifyCard({
            transactionId: txnId,
            status: 'Declined',
            reason,
          });
          setTransaction(declined.transaction);
          setIdempotencyKey(createIdempotencyKey());
        } catch {
          // Ignore failure sync errors
        } finally {
          setBusy(false);
        }
      });

      rzp.open();
      setBusy(false);
    } catch (err) {
      setError(err.message || 'Could not start Razorpay Card Checkout.');
      setBusy(false);
    }
  }

  async function handleCancelPending() {
    if (!transaction || transaction.status !== 'Pending') return;
    setBusy(true);
    setError('');
    try {
      const res = await api.cancelPayment(transaction.id);
      setTransaction(res.transaction);
      setIdempotencyKey(createIdempotencyKey());
    } catch (err) {
      setError(err.message || 'Failed to cancel transaction.');
    } finally {
      setBusy(false);
    }
  }

  const upiReady = Boolean(capabilities?.upi?.enabled);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs">
      <div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 className="text-lg font-bold text-slate-900">Unified POS Payment Checkout</h2>
            <p className="text-xs text-slate-500">
              Secure billing checkout • Customer: {orderRequest.customerName}
            </p>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={onClose}
            className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-800"
          >
            Close
          </button>
        </div>

        <div className="space-y-5 p-6">
          {/* Order Amount & Reference Summary */}
          <div className="grid gap-3 rounded-2xl border border-slate-200 bg-slate-50 p-4 sm:grid-cols-3">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Total Order Amount
              </p>
              <p className="mt-1 text-2xl font-bold text-slate-900">
                {formatCurrency(totalAmount)}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Selected Method
              </p>
              <p className="mt-1 text-sm font-semibold text-indigo-700">{selectedMethod}</p>
              <p className="text-[11px] text-slate-500">
                {orderRequest.itemCount} {orderRequest.itemCount === 1 ? 'item' : 'items'}
              </p>
            </div>
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Transaction Status
              </p>
              <span
                className={`mt-1 inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                  STATUS_BADGE[transaction?.status || 'Pending']
                }`}
              >
                {transaction ? transaction.status : 'Ready to Pay'}
              </span>
              {transaction?.paymentReference && (
                <p className="mt-1 truncate font-mono text-[10px] text-slate-500">
                  Ref: {transaction.paymentReference}
                </p>
              )}
            </div>
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
              {error}
            </div>
          )}

          {/* Completed Confirmation */}
          {transaction?.status === 'Successful' && completedSale ? (
            <div className="space-y-4 rounded-2xl border border-emerald-200 bg-emerald-50 p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <h3 className="text-base font-bold text-emerald-900">
                    Payment Confirmed &amp; Invoice Generated
                  </h3>
                  <p className="mt-1 text-xs text-emerald-800">
                    Verified via <span className="font-semibold">{transaction.verifiedVia}</span> •
                    Invoice <span className="font-mono font-semibold">{completedSale.invoiceNumber}</span>
                  </p>
                </div>
                <span className="rounded-full bg-emerald-600 px-3 py-1 text-xs font-semibold text-white">
                  Successful
                </span>
              </div>

              <div className="grid gap-2 rounded-xl bg-white p-3.5 text-xs sm:grid-cols-2">
                <div>
                  <span className="text-slate-500">Transaction ID: </span>
                  <span className="font-mono font-semibold text-slate-900">{transaction.id}</span>
                </div>
                <div>
                  <span className="text-slate-500">Payment Ref ID: </span>
                  <span className="font-mono font-semibold text-slate-900">
                    {transaction.paymentReference}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500">Amount Paid: </span>
                  <span className="font-semibold text-slate-900">
                    {formatCurrency(completedSale.total)}
                  </span>
                </div>
                {isPosOperator && transaction.method === 'Cash' && (
                  <div>
                    <span className="text-slate-500">Change Returned: </span>
                    <span className="font-semibold text-emerald-700">
                      {formatCurrency(completedSale.changeDue)}
                    </span>
                  </div>
                )}
                {transaction.cardLast4 && (
                  <div>
                    <span className="text-slate-500">Card: </span>
                    <span className="font-semibold uppercase text-slate-900">
                      {transaction.cardBrand} •••• {transaction.cardLast4}
                    </span>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => onPaymentSuccess(completedSale, transaction)}
                className="w-full rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-emerald-700"
              >
                View &amp; Print Receipt
              </button>
            </div>
          ) : (
            <>
              {/* Payment Method Tabs (Role-Controlled) */}
              {!transaction && (
                <div>
                  <label className="block text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Select Payment Method
                  </label>
                  <div
                    className={`mt-2 grid gap-2.5 ${
                      allowedMethods.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                    }`}
                  >
                    {allowedMethods.map((method) => (
                      <button
                        key={method}
                        type="button"
                        onClick={() => {
                          setSelectedMethod(method);
                          setError('');
                        }}
                        className={`rounded-xl border px-3 py-2.5 text-sm font-semibold transition ${
                          selectedMethod === method
                            ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                            : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                        }`}
                      >
                        {method === 'Card'
                          ? isPosOperator
                            ? 'Card (POS)'
                            : 'Card'
                          : method === 'UPI'
                          ? 'UPI QR / ID'
                          : 'Cash'}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* A. Cash Payment Panel (Admin & Billing Staff Only) */}
              {isPosOperator && selectedMethod === 'Cash' && !transaction && (
                <form
                  onSubmit={handleConfirmCash}
                  className="space-y-4 rounded-2xl border border-slate-200 p-5"
                >
                  <div className="flex items-center justify-between">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">Cash Register Payment</h3>
                      <p className="text-xs text-slate-500">
                        Enter received cash amount to calculate change due and generate receipt.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCashReceived(totalAmount.toFixed(2))}
                      className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      Exact ({formatCurrency(totalAmount)})
                    </button>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-700">
                      Cash Received (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={cashReceived}
                      onChange={(e) => setCashReceived(e.target.value)}
                      placeholder="0.00"
                      required
                      className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2.5 text-base font-semibold text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-200"
                    />
                  </div>

                  <div className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
                    <span className="font-medium text-slate-600">Change to Return</span>
                    <span className="text-lg font-bold text-emerald-700">
                      {formatCurrency(changeDue)}
                    </span>
                  </div>

                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {busy ? 'Recording Cash Sale...' : 'Confirm Cash Payment & Generate Bill'}
                  </button>
                </form>
              )}

              {/* B. UPI Payment Panel */}
              {selectedMethod === 'UPI' && (
                <div className="space-y-4 rounded-2xl border border-slate-200 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        UPI Payment (QR Code &amp; UPI ID)
                      </h3>
                      <p className="text-xs text-slate-500">
                        Creates a unique QR code for this bill and automatically confirms payment.
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                        upiReady
                          ? 'bg-emerald-100 text-emerald-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {upiReady ? 'Gateway Ready' : 'Gateway Credentials Required'}
                    </span>
                  </div>

                  {!transaction ? (
                    <form onSubmit={handleInitiateUpi} className="space-y-4">
                      <div className="grid grid-cols-2 gap-2">
                        <button
                          type="button"
                          onClick={() => setUpiMode('qr')}
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                            upiMode === 'qr'
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          Scan UPI QR Code
                        </button>
                        <button
                          type="button"
                          onClick={() => setUpiMode('vpa')}
                          className={`rounded-xl border px-3 py-2 text-xs font-semibold ${
                            upiMode === 'vpa'
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-700'
                              : 'border-slate-300 text-slate-700'
                          }`}
                        >
                          UPI ID (VPA)
                        </button>
                      </div>

                      {upiMode === 'vpa' && (
                        <div>
                          <label className="block text-xs font-medium text-slate-700">
                            Customer UPI ID (VPA)
                          </label>
                          <input
                            type="text"
                            value={upiId}
                            onChange={(e) => setUpiId(e.target.value)}
                            placeholder="e.g. customer@okaxis"
                            required
                            className="mt-1 w-full rounded-xl border border-slate-300 px-3.5 py-2 text-sm focus:border-indigo-500 focus:outline-none"
                          />
                        </div>
                      )}

                      <button
                        type="submit"
                        disabled={busy || !upiReady}
                        className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:bg-slate-300"
                      >
                        {busy ? 'Generating UPI QR...' : 'Generate Unique UPI QR & Await Verification'}
                      </button>
                    </form>
                  ) : (
                    <div className="space-y-4 text-center">
                      {transaction.qrCodeUrl && (
                        <div className="mx-auto inline-block rounded-2xl border border-slate-200 bg-white p-3 shadow-xs">
                          <img
                            src={transaction.qrCodeUrl}
                            alt="UPI QR Code"
                            className="h-52 w-52 object-contain"
                          />
                        </div>
                      )}

                      {transaction.paymentUrl && transaction.status === 'Pending' && (
                        <div>
                          <a
                            href={transaction.paymentUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                          >
                            Open Razorpay Payment Page
                          </a>
                        </div>
                      )}

                      <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-left text-xs sm:grid-cols-2">
                        <div>
                          <span className="text-slate-500">Transaction ID: </span>
                          <span className="font-mono font-semibold">{transaction.id}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Order Ref: </span>
                          <span className="font-mono font-semibold">{transaction.orderReference}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Gateway Ref: </span>
                          <span className="font-mono">{transaction.paymentReference}</span>
                        </div>
                        {transaction.upiId && (
                          <div>
                            <span className="text-slate-500">UPI ID: </span>
                            <span className="font-mono">{transaction.upiId}</span>
                          </div>
                        )}
                      </div>

                      {transaction.status === 'Pending' && (
                        <div className="flex gap-3">
                          <button
                            type="button"
                            onClick={checkStatus}
                            className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
                          >
                            Verify Gateway Status
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handleCancelPending}
                            className="rounded-xl border border-rose-200 px-4 py-2.5 text-sm font-semibold text-rose-600 hover:bg-rose-50"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {['Failed', 'Cancelled'].includes(transaction.status) && (
                        <div className="space-y-3">
                          <p className="text-xs font-medium text-rose-700">
                            {transaction.failureReason || `UPI transaction ${transaction.status.toLowerCase()}.`}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setTransaction(null);
                              setIdempotencyKey(createIdempotencyKey());
                            }}
                            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Try Another Payment
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* C. Card Payment — Razorpay Secure Checkout */}
              {selectedMethod === 'Card' && (
                <div className="space-y-4 rounded-2xl border border-slate-200 p-5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-semibold text-slate-900">
                        Card Payment — Razorpay Secure Checkout
                      </h3>
                      <p className="text-xs text-slate-500">
                        Accept Credit and Debit Card payments safely through verified online checkout.
                      </p>
                    </div>
                    <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-700">
                      Credit &amp; Debit Cards
                    </span>
                  </div>

                  {!transaction ? (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handlePayWithCard}
                      className="w-full rounded-xl bg-indigo-600 px-4 py-3 text-sm font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                    >
                      {busy
                        ? 'Opening Razorpay Card Checkout...'
                        : `Pay ${formatCurrency(totalAmount)} with Card`}
                    </button>
                  ) : (
                    <div className="space-y-4">
                      <div className="grid gap-2 rounded-xl bg-slate-50 p-3 text-xs sm:grid-cols-2">
                        <div>
                          <span className="text-slate-500">Transaction ID: </span>
                          <span className="font-mono font-semibold">{transaction.id}</span>
                        </div>
                        <div>
                          <span className="text-slate-500">Razorpay Order: </span>
                          <span className="font-mono">{transaction.providerOrderId}</span>
                        </div>
                      </div>

                      {transaction.status === 'Pending' && (
                        <div className="flex gap-3">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={handlePayWithCard}
                            className="flex-1 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                          >
                            Reopen Card Checkout
                          </button>
                          <button
                            type="button"
                            onClick={checkStatus}
                            className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Sync Status
                          </button>
                        </div>
                      )}

                      {['Declined', 'Failed', 'Cancelled'].includes(transaction.status) && (
                        <div className="space-y-3">
                          <p className="text-xs font-medium text-rose-700">
                            {transaction.failureReason || `Card transaction ${transaction.status.toLowerCase()}.`}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              setTransaction(null);
                              setError('');
                              setIdempotencyKey(createIdempotencyKey());
                            }}
                            className="rounded-xl border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            Retry Card Payment
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
