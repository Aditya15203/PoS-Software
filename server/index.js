import './loadEnv.js';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import {
  DB_PATH,
  adjustProductStock,
  changeAdminPassword,
  checkpointWalForBackup,
  closeShift,
  computeValidatedOrder,
  createCashPaymentAtomic,
  createCustomerRecord,
  createHeldBill,
  createPendingGatewayTransaction,
  createProduct,
  createSession,
  createStaffAccount,
  createUser,
  deleteHeldBill,
  deleteProduct,
  deleteSession,
  finalizePaidTransactionAtomic,
  findTransactionByIdempotencyKey,
  findTransactionByProviderIds,
  findUserByEmail,
  getActiveRazorpayCredentials,
  getAdminSettings,
  getLicenseStatus,
  getOpenShift,
  getSaleById,
  getStaffReconciliationReport,
  getStoreSettings,
  getTransactionById,
  getUserBySessionToken,
  listHeldBills,
  listProducts,
  listSales,
  listStaffAccounts,
  listTransactions,
  mapUser,
  openShift,
  renewLicense,
  resetDemoData,
  resetStaffPassword,
  returnOrVoidSaleAtomic,
  searchCustomersWithDemand,
  setStaffActiveStatus,
  updateAdminPin,
  updateProduct,
  updateStoreSettings,
  updateTransactionTerminalStatus,
  verifyAdminPin,
  verifyPassword,
  voidSaleAtomic,
} from './db.js';
import {
  cancelRazorpayTransaction,
  createRazorpayCardOrder,
  fetchRazorpayTransactionStatus,
  getPaymentCapabilities,
  initiateRazorpayUpi,
  isValidUpiVpa,
  verifyRazorpayCardPayment,
  verifyRazorpayWebhookSignature,
} from './payments.js';

const PORT = Number(process.env.PORT) || 4099;
const app = express();

// Server-side webhooks must receive raw body bytes for HMAC signature verification
app.post(
  '/api/webhooks/payments/upi',
  express.raw({ type: 'application/json' }),
  (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    if (!verifyRazorpayWebhookSignature(req.body, signature)) {
      return res.status(401).json({ error: 'Invalid UPI webhook signature.' });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }

    const eventType = event?.event || '';
    const paymentEntity = event?.payload?.payment?.entity;
    const qrEntity = event?.payload?.qr_code?.entity;
    const plinkEntity = event?.payload?.payment_link?.entity;

    const txnRow = findTransactionByProviderIds({
      providerQrId:
        qrEntity?.id ||
        plinkEntity?.id ||
        paymentEntity?.notes?.qr_code_id ||
        '',
      providerOrderId:
        paymentEntity?.order_id || plinkEntity?.order_id || '',
    });

    if (!txnRow) {
      return res.json({ received: true, ignored: 'Transaction not tracked locally.' });
    }

    try {
      if (
        eventType === 'payment.captured' ||
        eventType === 'qr_code.credited' ||
        eventType === 'payment_link.paid'
      ) {
        finalizePaidTransactionAtomic({
          transactionId: txnRow.id,
          providerPaymentId: paymentEntity?.id || plinkEntity?.id || '',
          paymentReference:
            paymentEntity?.acquirer_data?.rrn ||
            paymentEntity?.id ||
            qrEntity?.id ||
            plinkEntity?.id ||
            '',
          verifiedVia: 'webhook',
          gatewayResponse: event,
        });
      } else if (eventType === 'payment.failed') {
        updateTransactionTerminalStatus({
          transactionId: txnRow.id,
          status: 'Failed',
          failureReason: paymentEntity?.error_description || 'UPI payment failed.',
          verifiedVia: 'webhook',
          gatewayResponse: event,
        });
      } else if (
        (eventType === 'qr_code.closed' && qrEntity?.close_reason !== 'paid') ||
        eventType === 'payment_link.cancelled' ||
        eventType === 'payment_link.expired'
      ) {
        updateTransactionTerminalStatus({
          transactionId: txnRow.id,
          status: 'Cancelled',
          failureReason: 'UPI QR / link closed or expired.',
          verifiedVia: 'webhook',
          gatewayResponse: event,
        });
      }
      return res.json({ received: true });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  }
);

app.post(
  '/api/webhooks/payments/card',
  express.raw({ type: 'application/json' }),
  (req, res) => {
    const signature = req.headers['x-razorpay-signature'];
    if (!verifyRazorpayWebhookSignature(req.body, signature)) {
      return res.status(401).json({ error: 'Invalid Card webhook signature.' });
    }

    let event;
    try {
      event = JSON.parse(req.body.toString('utf8'));
    } catch {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }

    const eventType = event?.event || '';
    const paymentEntity = event?.payload?.payment?.entity;
    const txnRow = findTransactionByProviderIds({
      providerOrderId: paymentEntity?.order_id || '',
    });

    if (!txnRow) {
      return res.json({ received: true, ignored: 'Transaction not tracked locally.' });
    }

    try {
      if (eventType === 'payment.captured' || eventType === 'order.paid') {
        finalizePaidTransactionAtomic({
          transactionId: txnRow.id,
          providerPaymentId: paymentEntity?.id || '',
          paymentReference:
            paymentEntity?.acquirer_data?.auth_code || paymentEntity?.id || '',
          cardBrand: paymentEntity?.card?.network || paymentEntity?.method || 'Card',
          cardLast4: paymentEntity?.card?.last4 || '',
          verifiedVia: 'webhook',
          gatewayResponse: { id: event.id, event: eventType, paymentId: paymentEntity?.id },
        });
      } else if (eventType === 'payment.failed') {
        updateTransactionTerminalStatus({
          transactionId: txnRow.id,
          status: 'Declined',
          failureReason: paymentEntity?.error_description || 'Card payment declined.',
          verifiedVia: 'webhook',
          gatewayResponse: { id: event.id, event: eventType, paymentId: paymentEntity?.id },
        });
      }
      return res.json({ received: true });
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  }
);

app.use(express.json());

function extractToken(req) {
  const header = req.headers.authorization || '';
  if (header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

function requireAuth(req, res, next) {
  const token = extractToken(req);
  const user = getUserBySessionToken(token);
  if (!user) {
    return res.status(401).json({ error: 'Authentication required.' });
  }
  req.user = user;
  req.token = token;
  return next();
}

function requirePermission(permission) {
  return (req, res, next) => {
    const perms = Array.isArray(req.user?.permissions) ? req.user.permissions : [];
    if (!perms.includes(permission)) {
      return res.status(403).json({ error: `Permission denied (${permission}).` });
    }
    return next();
  };
}

function requireActiveLicense(_req, res, next) {
  const license = getLicenseStatus();
  if (license.isExpired) {
    return res.status(402).json({
      error: `POS License expired on ${license.licenseExpiry}. Renew your subscription key in Store & Security Settings to create new bills.`,
      license,
    });
  }
  return next();
}

function sanitizeSaleForRole(sale, role) {
  if (!sale || role === 'admin') return sale;
  return {
    ...sale,
    items: (sale.items || []).map(({ costPrice: _c, ...rest }) => rest),
  };
}

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, database: 'sqlite', dbPath: DB_PATH });
});

app.get('/api/settings', (_req, res) => {
  res.json({ settings: getStoreSettings(), license: getLicenseStatus() });
});

app.get('/api/admin/settings', requireAuth, requirePermission('settings:manage'), (_req, res) => {
  res.json({ settings: getAdminSettings(), license: getLicenseStatus() });
});

app.put('/api/settings', requireAuth, requirePermission('settings:manage'), (req, res) => {
  const adminSettings = updateStoreSettings(req.body || {});
  res.json({
    settings: adminSettings,
    publicSettings: getStoreSettings(),
    license: getLicenseStatus(),
  });
});

app.post('/api/admin/change-password', requireAuth, requirePermission('settings:manage'), (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  try {
    const result = changeAdminPassword({
      userId: req.user.id,
      currentPassword,
      newPassword,
    });
    return res.json(result);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.get('/api/admin/backup', requireAuth, requirePermission('settings:manage'), (_req, res) => {
  const dbPath = checkpointWalForBackup();
  const dateStamp = new Date().toISOString().slice(0, 10);
  return res.download(dbPath, `adityas-pos-backup-${dateStamp}.db`);
});

app.get('/api/license/status', requireAuth, (_req, res) => {
  res.json({ license: getLicenseStatus() });
});

app.post('/api/license/renew', requireAuth, requirePermission('settings:manage'), (req, res) => {
  try {
    const license = renewLicense(req.body?.licenseKey);
    return res.json({ license });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.post('/api/auth/login', (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ error: 'Email and password are required.' });
  }

  const userRow = findUserByEmail(email);
  if (!userRow || !verifyPassword(password, userRow.password_hash)) {
    return res.status(401).json({ error: 'Invalid email or password.' });
  }
  if (userRow.is_active === 0) {
    return res.status(403).json({
      error: 'Your account has been deactivated by Admin. Please contact your manager.',
    });
  }

  const token = createSession(userRow.id);
  const user = mapUser(userRow);
  return res.json({ token, user });
});

app.post('/api/auth/verify-admin-pin', requireAuth, (req, res) => {
  const { pin } = req.body || {};
  if (!verifyAdminPin(pin)) {
    return res.status(403).json({ error: 'Invalid Admin Security PIN.' });
  }
  return res.json({ valid: true });
});

app.post('/api/auth/register', (req, res) => {
  const { name, email, password, phone } = req.body || {};
  const trimmedName = String(name || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!trimmedName) {
    return res.status(400).json({ error: 'Full name is required.' });
  }
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return res.status(400).json({ error: 'A valid email address is required.' });
  }
  if (!password || String(password).length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters long.' });
  }
  if (findUserByEmail(normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  // Server enforces customer role on unified self-signup
  const user = createUser({
    name: trimmedName,
    email: normalizedEmail,
    password: String(password),
    phone: String(phone || '').trim(),
  });
  const token = createSession(user.id);
  return res.status(201).json({ token, user });
});

app.get('/api/auth/me', requireAuth, (req, res) => {
  res.json({ user: req.user });
});

app.post('/api/auth/logout', (req, res) => {
  const token = extractToken(req);
  deleteSession(token);
  res.json({ ok: true });
});

app.get('/api/products', requireAuth, (req, res) => {
  const includeCost = req.user.permissions.includes('inventory:manage');
  res.json({ products: listProducts(includeCost) });
});

app.post('/api/products', requireAuth, requirePermission('inventory:manage'), (req, res) => {
  const { name, sku, price, stock } = req.body || {};
  if (!String(name || '').trim() || !String(sku || '').trim()) {
    return res.status(400).json({ error: 'Product name and SKU are required.' });
  }
  if (!Number.isFinite(Number(price)) || Number(price) <= 0) {
    return res.status(400).json({ error: 'Selling price must be greater than 0.' });
  }
  if (!Number.isFinite(Number(stock)) || Number(stock) < 0) {
    return res.status(400).json({ error: 'Stock quantity must be 0 or higher.' });
  }

  try {
    const product = createProduct(req.body);
    return res.status(201).json({ product });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: `SKU "${String(sku).toUpperCase()}" already exists.` });
    }
    throw err;
  }
});

app.put('/api/products/:id', requireAuth, requirePermission('inventory:manage'), (req, res) => {
  try {
    const updated = updateProduct(req.params.id, req.body || {});
    if (!updated) {
      return res.status(404).json({ error: 'Product not found.' });
    }
    return res.json({ product: updated });
  } catch (err) {
    if (String(err.message).includes('UNIQUE')) {
      return res.status(409).json({ error: 'Another product already uses this SKU.' });
    }
    throw err;
  }
});

app.patch('/api/products/:id/stock', requireAuth, requirePermission('inventory:manage'), (req, res) => {
  const delta = Number.parseInt(req.body?.delta, 10);
  if (!Number.isFinite(delta)) {
    return res.status(400).json({ error: 'Valid stock delta is required.' });
  }
  const updated = adjustProductStock(req.params.id, delta);
  if (!updated) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ product: updated });
});

app.delete('/api/products/:id', requireAuth, requirePermission('inventory:manage'), (req, res) => {
  const deleted = deleteProduct(req.params.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Product not found.' });
  }
  return res.json({ ok: true });
});

app.get('/api/sales', requireAuth, requirePermission('sales:view_all'), (_req, res) => {
  res.json({ sales: listSales({ includeCost: true }) });
});

app.get('/api/sales/my', requireAuth, requirePermission('orders:view_own'), (req, res) => {
  res.json({
    sales: listSales({
      customerId: req.user.id,
      customerEmail: req.user.email,
      includeCost: false,
    }),
  });
});

app.get('/api/sales/shift', requireAuth, requirePermission('shift:manage'), (req, res) => {
  res.json({
    sales: listSales({
      staffUserId: req.user.id,
      includeCost: false,
    }),
  });
});

app.post('/api/sales/:id/void', requireAuth, requirePermission('sales:void'), (req, res) => {
  const sale = voidSaleAtomic(req.params.id);
  if (!sale) {
    return res.status(404).json({ error: 'Sale not found.' });
  }
  return res.json({ sale });
});

app.post('/api/sales/:id/return', requireAuth, requirePermission('sales:void'), (req, res) => {
  try {
    const sale = returnOrVoidSaleAtomic({
      saleId: req.params.id,
      returnItems: req.body?.returnItems || null,
    });
    if (!sale) {
      return res.status(404).json({ error: 'Sale not found.' });
    }
    return res.json({ sale });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

// Shift & Cash Drawer Management (Billing Staff)
app.get('/api/shifts/current', requireAuth, requirePermission('shift:manage'), (req, res) => {
  res.json({ shift: getOpenShift(req.user.id) });
});

app.post('/api/shifts/open', requireAuth, requirePermission('shift:manage'), (req, res) => {
  const openingCash = Number(req.body?.openingCash);
  if (!Number.isFinite(openingCash) || openingCash < 0) {
    return res.status(400).json({ error: 'Enter a valid opening drawer cash amount (0 or more).' });
  }
  const shift = openShift({
    userId: req.user.id,
    userName: req.user.name,
    openingCash,
  });
  return res.status(201).json({ shift });
});

app.post('/api/shifts/close', requireAuth, requirePermission('shift:manage'), (req, res) => {
  const { shiftId, closingCash } = req.body || {};
  if (!shiftId || !Number.isFinite(Number(closingCash)) || Number(closingCash) < 0) {
    return res.status(400).json({ error: 'Valid shiftId and closing cash amount are required.' });
  }
  try {
    const shift = closeShift({
      shiftId,
      userId: req.user.id,
      closingCash: Number(closingCash),
    });
    return res.json({ shift });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

// Held / Parked Bills
app.get('/api/held-bills', requireAuth, requirePermission('pos:hold'), (req, res) => {
  res.json({ heldBills: listHeldBills(req.user.id) });
});

app.post('/api/held-bills', requireAuth, requirePermission('pos:hold'), (req, res) => {
  try {
    const heldBill = createHeldBill({
      userId: req.user.id,
      ...(req.body || {}),
    });
    return res.status(201).json({ heldBill });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.delete('/api/held-bills/:id', requireAuth, requirePermission('pos:hold'), (req, res) => {
  const deleted = deleteHeldBill(req.params.id, req.user.id);
  if (!deleted) {
    return res.status(404).json({ error: 'Held bill not found.' });
  }
  return res.json({ ok: true });
});

// Admin Staff Management & Reconciliation
app.get('/api/admin/staff', requireAuth, requirePermission('staff:manage'), (_req, res) => {
  res.json({ staff: listStaffAccounts() });
});

app.post('/api/admin/staff', requireAuth, requirePermission('staff:manage'), (req, res) => {
  const { name, email, password, phone } = req.body || {};
  const trimmedName = String(name || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!trimmedName) {
    return res.status(400).json({ error: 'Staff name is required.' });
  }
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (!password || String(password).length < 4) {
    return res.status(400).json({ error: 'Password must be at least 4 characters long.' });
  }
  if (findUserByEmail(normalizedEmail)) {
    return res.status(409).json({ error: 'An account with this email already exists.' });
  }

  const staff = createStaffAccount({
    name: trimmedName,
    email: normalizedEmail,
    password: String(password),
    phone,
  });
  return res.status(201).json({ staff });
});

app.patch('/api/admin/staff/:id/status', requireAuth, requirePermission('staff:manage'), (req, res) => {
  const updated = setStaffActiveStatus(req.params.id, Boolean(req.body?.isActive));
  if (!updated) {
    return res.status(404).json({ error: 'Staff account not found.' });
  }
  return res.json({ staff: updated });
});

app.post('/api/admin/staff/:id/reset-password', requireAuth, requirePermission('staff:manage'), (req, res) => {
  const password = String(req.body?.password || '');
  if (password.length < 4) {
    return res.status(400).json({ error: 'New password must be at least 4 characters.' });
  }
  const result = resetStaffPassword(req.params.id, password);
  if (!result) {
    return res.status(404).json({ error: 'Staff account not found.' });
  }
  return res.json(result);
});

app.put('/api/admin/security-pin', requireAuth, requirePermission('settings:manage'), (req, res) => {
  try {
    const result = updateAdminPin(req.body?.pin);
    return res.json(result);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.get('/api/admin/reports/staff-reconciliation', requireAuth, requirePermission('sales:view_all'), (req, res) => {
  const report = getStaffReconciliationReport(req.query.date || '');
  res.json(report);
});

// Automated Backend Customer Demand Query Endpoint
app.get('/api/customers', requireAuth, requirePermission('customers:view'), (req, res) => {
  const result = searchCustomersWithDemand({
    q: req.query.q || '',
    demandTier: req.query.demandTier || 'all',
    category: req.query.category || 'all',
    minOrders: req.query.minOrders || 0,
    sortBy: req.query.sortBy || 'demand_spent',
  });
  res.json(result);
});

app.post('/api/customers', requireAuth, requirePermission('customers:manage'), (req, res) => {
  const { name, email, phone } = req.body || {};
  const trimmedName = String(name || '').trim();
  const normalizedEmail = String(email || '').trim().toLowerCase();

  if (!trimmedName) {
    return res.status(400).json({ error: 'Customer name is required.' });
  }
  if (!normalizedEmail || !normalizedEmail.includes('@')) {
    return res.status(400).json({ error: 'Valid email address is required.' });
  }
  if (findUserByEmail(normalizedEmail)) {
    return res.status(409).json({ error: 'A customer with this email already exists.' });
  }

  const customer = createCustomerRecord({
    name: trimmedName,
    email: normalizedEmail,
    phone,
  });
  return res.status(201).json({ customer });
});

// Unified Payment Gateway APIs
app.get('/api/payments/capabilities', requireAuth, (_req, res) => {
  res.json({ capabilities: getPaymentCapabilities() });
});

app.get('/api/payments', requireAuth, (req, res) => {
  const canViewAll = req.user.permissions.includes('transactions:view_all');
  const transactions = canViewAll
    ? listTransactions()
    : listTransactions({ userId: req.user.id });
  res.json({ transactions });
});

app.post('/api/payments/cash', requireAuth, requirePermission('payments:cash'), requireActiveLicense, (req, res) => {
  const idempotencyKey =
    String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').trim() ||
    `cash-${crypto.randomUUID()}`;

  try {
    const result = createCashPaymentAtomic({
      user: req.user,
      payload: req.body || {},
      idempotencyKey,
    });
    return res.status(result.deduplicated ? 200 : 201).json(result);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.post('/api/payments/upi/initiate', requireAuth, requirePermission('payments:upi'), requireActiveLicense, async (req, res) => {
  const idempotencyKey =
    String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').trim() ||
    `upi-${crypto.randomUUID()}`;

  const existing = findTransactionByIdempotencyKey(idempotencyKey);
  if (existing) {
    const sale = existing.saleId
      ? getSaleById(existing.saleId, req.user.role === 'admin')
      : null;
    return res.json({ transaction: existing, sale, deduplicated: true });
  }

  const upiMode = req.body?.upiMode === 'vpa' ? 'vpa' : 'qr';
  const upiId = String(req.body?.upiId || '').trim();
  if (upiMode === 'vpa' && !isValidUpiVpa(upiId)) {
    return res.status(400).json({
      error: 'Enter a valid UPI ID (e.g., customer@okaxis or name@upi).',
    });
  }

  try {
    const order = computeValidatedOrder({ user: req.user, payload: req.body || {} });
    const txnId = `TXN-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const orderReference = `ORD-${Date.now().toString().slice(-8)}`;

    const gw = await initiateRazorpayUpi({
      amount: order.total,
      orderReference,
      transactionId: txnId,
      customerName: order.customerName,
      upiMode,
      upiId,
    });

    const transaction = createPendingGatewayTransaction({
      id: txnId,
      idempotencyKey,
      orderReference,
      userId: req.user.id,
      method: 'UPI',
      provider: gw.provider,
      providerOrderId: gw.providerOrderId,
      providerQrId: gw.providerQrId,
      paymentReference: gw.paymentReference,
      amount: order.total,
      currency: gw.currency,
      upiId,
      qrCodeUrl: gw.qrCodeUrl,
      orderPayload: order,
      gatewayResponse: gw.gatewayResponse,
    });

    return res.status(201).json({ transaction });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.post('/api/payments/card/initiate', requireAuth, requirePermission('payments:card'), requireActiveLicense, async (req, res) => {
  const idempotencyKey =
    String(req.headers['idempotency-key'] || req.body?.idempotencyKey || '').trim() ||
    `card-${crypto.randomUUID()}`;

  const existing = findTransactionByIdempotencyKey(idempotencyKey);
  if (existing) {
    const sale = existing.saleId
      ? getSaleById(existing.saleId, req.user.role === 'admin')
      : null;
    return res.json({
      transaction: existing,
      sale,
      key_id: getActiveRazorpayCredentials().keyId,
      order_id: existing.providerOrderId,
      amount: Math.round(Number(existing.amount) * 100),
      currency: existing.currency,
      deduplicated: true,
    });
  }

  try {
    const order = computeValidatedOrder({ user: req.user, payload: req.body || {} });
    const txnId = `TXN-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const orderReference = `ORD-${Date.now().toString().slice(-8)}`;

    const gw = await createRazorpayCardOrder({
      amount: order.total,
      orderReference,
      transactionId: txnId,
    });

    const transaction = createPendingGatewayTransaction({
      id: txnId,
      idempotencyKey,
      orderReference,
      userId: req.user.id,
      method: 'Card',
      provider: gw.provider,
      providerOrderId: gw.orderId,
      paymentReference: gw.paymentReference,
      amount: order.total,
      currency: gw.currency,
      orderPayload: order,
      gatewayResponse: gw.gatewayResponse,
    });

    return res.status(201).json({
      transaction,
      key_id: gw.keyId,
      order_id: gw.orderId,
      amount: gw.amount,
      currency: gw.currency,
      customer: {
        name: order.customerName,
        email: order.customerEmail || req.user.email,
      },
    });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.post('/api/payments/card/verify', requireAuth, requirePermission('payments:card'), async (req, res) => {
  const {
    transactionId,
    razorpay_order_id,
    razorpay_payment_id,
    razorpay_signature,
    status,
    reason,
  } = req.body || {};

  if (!transactionId) {
    return res.status(400).json({ error: 'transactionId is required.' });
  }

  const found = getTransactionById(transactionId);
  if (!found) {
    return res.status(404).json({ error: 'Transaction not found.' });
  }

  const { raw: txnRow, mapped } = found;
  const canViewAll = req.user.permissions.includes('transactions:view_all');
  if (!canViewAll && txnRow.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this transaction.' });
  }

  if (txnRow.status === 'Successful' && txnRow.sale_id) {
    return res.json({
      transaction: mapped,
      sale: getSaleById(txnRow.sale_id, req.user.role === 'admin'),
      deduplicated: true,
    });
  }

  if (status === 'Cancelled' || status === 'Declined') {
    const updated = updateTransactionTerminalStatus({
      transactionId: txnRow.id,
      status,
      failureReason: reason || `Card payment ${status.toLowerCase()}.`,
      verifiedVia: 'razorpay_checkout',
    });
    return res.json({ transaction: updated, sale: null });
  }

  if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
    return res.status(400).json({
      error: 'razorpay_order_id, razorpay_payment_id, and razorpay_signature are required.',
    });
  }

  try {
    const verified = await verifyRazorpayCardPayment({
      txnRow,
      razorpayOrderId: razorpay_order_id,
      razorpayPaymentId: razorpay_payment_id,
      razorpaySignature: razorpay_signature,
    });

    const finalized = finalizePaidTransactionAtomic({
      transactionId: txnRow.id,
      providerPaymentId: verified.providerPaymentId,
      paymentReference: verified.paymentReference,
      cardBrand: verified.cardBrand,
      cardLast4: verified.cardLast4,
      verifiedVia: 'razorpay_signature_hmac',
      gatewayResponse: verified.gatewayResponse,
    });

    return res.json({
      ...finalized,
      sale: sanitizeSaleForRole(finalized.sale, req.user.role),
    });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
});

app.get('/api/payments/:id/status', requireAuth, async (req, res) => {
  const found = getTransactionById(req.params.id);
  if (!found) {
    return res.status(404).json({ error: 'Transaction not found.' });
  }

  const { raw: txnRow, mapped } = found;
  const canViewAll = req.user.permissions.includes('transactions:view_all');
  if (!canViewAll && txnRow.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this transaction.' });
  }

  if (txnRow.status !== 'Pending') {
    const sale = txnRow.sale_id
      ? getSaleById(txnRow.sale_id, req.user.role === 'admin')
      : null;
    return res.json({ transaction: mapped, sale });
  }

  try {
    let gatewayStatus = { status: 'Pending' };
    if (txnRow.provider === 'razorpay') {
      gatewayStatus = await fetchRazorpayTransactionStatus(txnRow);
    }

    if (gatewayStatus.status === 'Successful') {
      const finalized = finalizePaidTransactionAtomic({
        transactionId: txnRow.id,
        providerPaymentId: gatewayStatus.providerPaymentId || '',
        paymentReference: gatewayStatus.paymentReference || '',
        cardBrand: gatewayStatus.cardBrand || '',
        cardLast4: gatewayStatus.cardLast4 || '',
        verifiedVia: 'gateway_api',
        gatewayResponse: gatewayStatus.gatewayResponse || {},
      });
      return res.json({
        ...finalized,
        sale: sanitizeSaleForRole(finalized.sale, req.user.role),
      });
    }

    if (['Failed', 'Cancelled', 'Declined'].includes(gatewayStatus.status)) {
      const updated = updateTransactionTerminalStatus({
        transactionId: txnRow.id,
        status: gatewayStatus.status,
        failureReason: gatewayStatus.failureReason || '',
        verifiedVia: 'gateway_api',
        gatewayResponse: gatewayStatus.gatewayResponse || {},
      });
      return res.json({ transaction: updated, sale: null });
    }

    return res.json({ transaction: mapped, sale: null });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

app.post('/api/payments/:id/cancel', requireAuth, async (req, res) => {
  const found = getTransactionById(req.params.id);
  if (!found) {
    return res.status(404).json({ error: 'Transaction not found.' });
  }

  const { raw: txnRow, mapped } = found;
  const canViewAll = req.user.permissions.includes('transactions:view_all');
  if (!canViewAll && txnRow.user_id !== req.user.id) {
    return res.status(403).json({ error: 'Access denied to this transaction.' });
  }

  if (txnRow.status !== 'Pending') {
    return res.json({ transaction: mapped });
  }

  try {
    if (txnRow.provider === 'razorpay') {
      await cancelRazorpayTransaction(txnRow);
    }
    const updated = updateTransactionTerminalStatus({
      transactionId: txnRow.id,
      status: 'Cancelled',
      failureReason: 'Cancelled by user.',
      verifiedVia: 'gateway_api',
    });
    return res.json({ transaction: updated });
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message });
  }
});

app.post('/api/admin/reset', requireAuth, requirePermission('settings:manage'), (_req, res) => {
  const data = resetDemoData();
  res.json({ ...data, adminSettings: getAdminSettings(), license: getLicenseStatus() });
});

// Serve built React frontend (/dist) on the backend port when /dist exists
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.join(__dirname, '../dist');

if (fs.existsSync(path.join(DIST_DIR, 'index.html'))) {
  app.use(express.static(DIST_DIR));
  // Express 5 catch-all syntax ('/{*splat}') so client-side routes refresh cleanly
  app.get('/{*splat}', (req, res) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ error: 'API endpoint not found.' });
    }
    return res.sendFile(path.join(DIST_DIR, 'index.html'));
  });
}

app.use((err, _req, res, _next) => {
  console.error('API error:', err);
  res.status(500).json({ error: 'Internal server error.' });
});

const server = app.listen(PORT, (err) => {
  if (err) {
    console.error(`Failed to start Aditya's POS API on port ${PORT}:`, err.message);
    process.exit(1);
  }
  console.log(`Aditya's POS API + SQLite running on http://localhost:${PORT}`);
  console.log(`SQLite database file: ${DB_PATH}`);
});

server.on('error', (err) => {
  console.error(`Server error on port ${PORT}:`, err.message);
  process.exit(1);
});
