import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';
import {
  DEFAULT_STORE_SETTINGS,
  INITIAL_PRODUCTS,
} from '../src/data/initialData.js';
import { INVALID_LICENSE_MESSAGE, verifyLicenseKey } from './license.js';
import {
  INITIAL_HISTORICAL_SALES,
  INITIAL_USERS,
  ROLE_DEFAULT_PERMISSIONS,
} from './seedData.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DB_DIR = path.resolve(__dirname, '..', 'database');
export const DB_PATH = path.join(DB_DIR, 'adityas-pos.db');

fs.mkdirSync(DB_DIR, { recursive: true });

export const db = new DatabaseSync(DB_PATH);
db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA synchronous = NORMAL;');
db.exec('PRAGMA busy_timeout = 5000;');
db.exec('PRAGMA foreign_keys = ON;');

db.exec(`
  CREATE TABLE IF NOT EXISTS settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    store_name TEXT NOT NULL,
    store_address TEXT NOT NULL,
    store_phone TEXT NOT NULL,
    default_tax_rate REAL NOT NULL DEFAULT 5,
    gst_number TEXT NOT NULL DEFAULT '',
    receipt_footer TEXT NOT NULL DEFAULT '',
    razorpay_key_id TEXT NOT NULL DEFAULT '',
    razorpay_key_secret TEXT NOT NULL DEFAULT '',
    license_key TEXT NOT NULL DEFAULT '',
    license_expiry TEXT NOT NULL DEFAULT '',
    admin_pin_hash TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS store_settings (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    store_name TEXT NOT NULL,
    store_address TEXT NOT NULL,
    store_phone TEXT NOT NULL,
    default_tax_rate REAL NOT NULL DEFAULT 5,
    admin_pin_hash TEXT NOT NULL DEFAULT '',
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE COLLATE NOCASE,
    phone TEXT NOT NULL DEFAULT '',
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'executive', 'customer')),
    is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS role_permissions (
    role TEXT NOT NULL CHECK (role IN ('admin', 'executive', 'customer')),
    permission TEXT NOT NULL,
    PRIMARY KEY (role, permission)
  );

  CREATE TABLE IF NOT EXISTS user_permissions (
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    permission TEXT NOT NULL,
    granted INTEGER NOT NULL DEFAULT 1 CHECK (granted IN (0, 1)),
    PRIMARY KEY (user_id, permission)
  );

  CREATE TABLE IF NOT EXISTS sessions (
    token TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS products (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    sku TEXT NOT NULL UNIQUE COLLATE NOCASE,
    category TEXT NOT NULL,
    cost_price REAL NOT NULL DEFAULT 0,
    price REAL NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    low_stock_threshold INTEGER NOT NULL DEFAULT 5,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sales (
    id TEXT PRIMARY KEY,
    invoice_number TEXT NOT NULL UNIQUE,
    customer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    customer_name TEXT NOT NULL,
    customer_email TEXT,
    subtotal REAL NOT NULL,
    discount_amount REAL NOT NULL DEFAULT 0,
    tax_rate REAL NOT NULL DEFAULT 0,
    tax_amount REAL NOT NULL DEFAULT 0,
    total REAL NOT NULL,
    payment_method TEXT NOT NULL,
    cash_received REAL NOT NULL,
    change_due REAL NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Voided')),
    payment_status TEXT NOT NULL DEFAULT 'Successful',
    payment_reference TEXT NOT NULL DEFAULT '',
    transaction_id TEXT NOT NULL DEFAULT '',
    idempotency_key TEXT,
    created_by_role TEXT NOT NULL,
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS sale_items (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    sale_id TEXT NOT NULL REFERENCES sales(id) ON DELETE CASCADE,
    product_id TEXT REFERENCES products(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    sku TEXT NOT NULL,
    unit_price REAL NOT NULL,
    cost_price REAL NOT NULL DEFAULT 0,
    quantity INTEGER NOT NULL,
    line_total REAL NOT NULL
  );

  CREATE TABLE IF NOT EXISTS payment_transactions (
    id TEXT PRIMARY KEY,
    idempotency_key TEXT NOT NULL UNIQUE,
    order_reference TEXT NOT NULL,
    sale_id TEXT REFERENCES sales(id) ON DELETE SET NULL,
    user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
    method TEXT NOT NULL CHECK (method IN ('Cash', 'UPI', 'Card')),
    provider TEXT NOT NULL,
    provider_order_id TEXT NOT NULL DEFAULT '',
    provider_payment_id TEXT NOT NULL DEFAULT '',
    provider_qr_id TEXT NOT NULL DEFAULT '',
    payment_reference TEXT NOT NULL DEFAULT '',
    amount REAL NOT NULL,
    currency TEXT NOT NULL DEFAULT 'INR',
    status TEXT NOT NULL CHECK (status IN ('Pending', 'Successful', 'Failed', 'Cancelled', 'Declined')),
    upi_id TEXT NOT NULL DEFAULT '',
    qr_code_url TEXT NOT NULL DEFAULT '',
    terminal_reader_id TEXT NOT NULL DEFAULT '',
    card_brand TEXT NOT NULL DEFAULT '',
    card_last4 TEXT NOT NULL DEFAULT '',
    failure_reason TEXT NOT NULL DEFAULT '',
    verified_via TEXT NOT NULL DEFAULT '',
    order_payload_json TEXT NOT NULL DEFAULT '{}',
    gateway_response_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS shifts (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    user_name TEXT NOT NULL,
    opening_cash REAL NOT NULL DEFAULT 0,
    closing_cash REAL,
    expected_cash REAL NOT NULL DEFAULT 0,
    cash_collected REAL NOT NULL DEFAULT 0,
    online_collected REAL NOT NULL DEFAULT 0,
    bills_count INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'closed')),
    opened_at TEXT NOT NULL,
    closed_at TEXT
  );

  CREATE TABLE IF NOT EXISTS held_bills (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    customer_name TEXT NOT NULL DEFAULT 'Walk-in Customer',
    customer_phone TEXT NOT NULL DEFAULT '',
    cart_json TEXT NOT NULL,
    discount_type TEXT NOT NULL DEFAULT 'percent',
    discount_value TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
  );

  CREATE TABLE IF NOT EXISTS used_license_keys (
    license_key TEXT PRIMARY KEY,
    plan TEXT NOT NULL,
    days_added INTEGER NOT NULL,
    new_expiry TEXT NOT NULL,
    redeemed_at TEXT NOT NULL
  );

  CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at DESC);
  CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);
  CREATE INDEX IF NOT EXISTS idx_sale_items_sale_id ON sale_items(sale_id);
  CREATE INDEX IF NOT EXISTS idx_sessions_user_id ON sessions(user_id);
  CREATE INDEX IF NOT EXISTS idx_txn_user_id ON payment_transactions(user_id);
  CREATE INDEX IF NOT EXISTS idx_txn_provider_order ON payment_transactions(provider_order_id);
  CREATE INDEX IF NOT EXISTS idx_txn_provider_qr ON payment_transactions(provider_qr_id);
  CREATE INDEX IF NOT EXISTS idx_shifts_user_status ON shifts(user_id, status);
  CREATE INDEX IF NOT EXISTS idx_held_bills_user ON held_bills(user_id, created_at DESC);
`);

function ensureColumn(tableName, columnName, definition) {
  const cols = db.prepare(`PRAGMA table_info(${tableName})`).all();
  if (!cols.some((col) => col.name === columnName)) {
    db.exec(`ALTER TABLE ${tableName} ADD COLUMN ${columnName} ${definition};`);
  }
}

function migrateTableConstraintsIfNeeded() {
  const usersMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'users'")
    .get();
  if (usersMeta?.sql && !usersMeta.sql.includes("'executive'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE users_new (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          email TEXT NOT NULL UNIQUE COLLATE NOCASE,
          phone TEXT NOT NULL DEFAULT '',
          password_hash TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('admin', 'executive', 'customer')),
          is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
          created_at TEXT NOT NULL
        );
        INSERT INTO users_new (id, name, email, phone, password_hash, role, is_active, created_at)
        SELECT id, name, email, COALESCE(phone, ''), password_hash, role, 1, created_at FROM users;
        DROP TABLE users;
        ALTER TABLE users_new RENAME TO users;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const rolePermMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'role_permissions'")
    .get();
  if (rolePermMeta?.sql && !rolePermMeta.sql.includes("'executive'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE role_permissions_new (
          role TEXT NOT NULL CHECK (role IN ('admin', 'executive', 'customer')),
          permission TEXT NOT NULL,
          PRIMARY KEY (role, permission)
        );
        INSERT INTO role_permissions_new (role, permission)
        SELECT role, permission FROM role_permissions;
        DROP TABLE role_permissions;
        ALTER TABLE role_permissions_new RENAME TO role_permissions;
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }

  const salesMeta = db
    .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'sales'")
    .get();
  if (salesMeta?.sql && !salesMeta.sql.includes("'Returned'")) {
    db.exec('PRAGMA foreign_keys = OFF;');
    db.exec('BEGIN IMMEDIATE;');
    try {
      db.exec(`
        CREATE TABLE sales_new (
          id TEXT PRIMARY KEY,
          invoice_number TEXT NOT NULL UNIQUE,
          customer_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          customer_name TEXT NOT NULL,
          customer_email TEXT,
          customer_phone TEXT NOT NULL DEFAULT '',
          staff_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
          staff_name TEXT NOT NULL DEFAULT '',
          shift_id TEXT,
          subtotal REAL NOT NULL,
          discount_amount REAL NOT NULL DEFAULT 0,
          tax_rate REAL NOT NULL DEFAULT 0,
          tax_amount REAL NOT NULL DEFAULT 0,
          total REAL NOT NULL,
          payment_method TEXT NOT NULL,
          cash_received REAL NOT NULL,
          change_due REAL NOT NULL DEFAULT 0,
          status TEXT NOT NULL DEFAULT 'Completed' CHECK (status IN ('Completed', 'Voided', 'Returned', 'Partially Returned')),
          payment_status TEXT NOT NULL DEFAULT 'Successful',
          payment_reference TEXT NOT NULL DEFAULT '',
          transaction_id TEXT NOT NULL DEFAULT '',
          idempotency_key TEXT,
          returned_amount REAL NOT NULL DEFAULT 0,
          returned_at TEXT,
          created_by_role TEXT NOT NULL,
          created_at TEXT NOT NULL
        );
        INSERT INTO sales_new (
          id, invoice_number, customer_id, customer_name, customer_email,
          subtotal, discount_amount, tax_rate, tax_amount, total,
          payment_method, cash_received, change_due, status,
          payment_status, payment_reference, transaction_id, idempotency_key,
          created_by_role, created_at
        )
        SELECT
          id, invoice_number, customer_id, customer_name, customer_email,
          subtotal, discount_amount, tax_rate, tax_amount, total,
          payment_method, cash_received, change_due, status,
          COALESCE(payment_status, 'Successful'),
          COALESCE(payment_reference, ''),
          COALESCE(transaction_id, ''),
          idempotency_key,
          created_by_role, created_at
        FROM sales;
        DROP TABLE sales;
        ALTER TABLE sales_new RENAME TO sales;
        CREATE INDEX IF NOT EXISTS idx_sales_created_at ON sales(created_at DESC);
        CREATE INDEX IF NOT EXISTS idx_sales_customer_id ON sales(customer_id);
        CREATE INDEX IF NOT EXISTS idx_sales_staff_id ON sales(staff_user_id);
      `);
      db.exec('COMMIT;');
    } catch (err) {
      db.exec('ROLLBACK;');
      throw err;
    } finally {
      db.exec('PRAGMA foreign_keys = ON;');
    }
  }
}

migrateTableConstraintsIfNeeded();

ensureColumn('store_settings', 'admin_pin_hash', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'phone', "TEXT NOT NULL DEFAULT ''");
ensureColumn('users', 'is_active', 'INTEGER NOT NULL DEFAULT 1');
ensureColumn('products', 'tax_rate', 'REAL NOT NULL DEFAULT 5');
ensureColumn('sales', 'payment_status', "TEXT NOT NULL DEFAULT 'Successful'");
ensureColumn('sales', 'payment_reference', "TEXT NOT NULL DEFAULT ''");
ensureColumn('sales', 'transaction_id', "TEXT NOT NULL DEFAULT ''");
ensureColumn('sales', 'idempotency_key', 'TEXT');
ensureColumn('sales', 'customer_phone', "TEXT NOT NULL DEFAULT ''");
ensureColumn('sales', 'staff_user_id', 'TEXT');
ensureColumn('sales', 'staff_name', "TEXT NOT NULL DEFAULT ''");
ensureColumn('sales', 'shift_id', 'TEXT');
ensureColumn('sales', 'returned_amount', 'REAL NOT NULL DEFAULT 0');
ensureColumn('sales', 'returned_at', 'TEXT');
ensureColumn('sale_items', 'returned_quantity', 'INTEGER NOT NULL DEFAULT 0');
db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_sales_idempotency ON sales(idempotency_key) WHERE idempotency_key IS NOT NULL;');

export function roundCurrency(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

export function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

export function verifyPassword(password, storedHash) {
  const [salt, keyHex] = String(storedHash || '').split(':');
  if (!salt || !keyHex) return false;
  const derived = crypto.scryptSync(password, salt, 64);
  const stored = Buffer.from(keyHex, 'hex');
  if (derived.length !== stored.length) return false;
  return crypto.timingSafeEqual(derived, stored);
}

function getLocalDateCompact(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}${m}${d}`;
}

function runInTransaction(fn) {
  db.exec('BEGIN IMMEDIATE;');
  try {
    const result = fn();
    db.exec('COMMIT;');
    return result;
  } catch (err) {
    try {
      db.exec('ROLLBACK;');
    } catch {
      // Ignore rollback errors if transaction already closed
    }
    throw err;
  }
}

function seedHistoricalSales() {
  const insertSale = db.prepare(`
    INSERT OR IGNORE INTO sales (
      id, invoice_number, customer_id, customer_name, customer_email,
      subtotal, discount_amount, tax_rate, tax_amount, total,
      payment_method, cash_received, change_due, status,
      payment_status, payment_reference, transaction_id, idempotency_key,
      created_by_role, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Completed', ?, ?, ?, ?, ?, ?)
  `);
  const insertItem = db.prepare(`
    INSERT INTO sale_items (sale_id, product_id, name, sku, unit_price, cost_price, quantity, line_total)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insertTxn = db.prepare(`
    INSERT OR IGNORE INTO payment_transactions (
      id, idempotency_key, order_reference, sale_id, user_id,
      method, provider, payment_reference, amount, currency,
      status, verified_via, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'INR', 'Successful', ?, ?, ?)
  `);

  for (const s of INITIAL_HISTORICAL_SALES) {
    const txnId = `txn-${s.id}`;
    const info = insertSale.run(
      s.id,
      s.invoiceNumber,
      s.customerId,
      s.customerName,
      s.customerEmail,
      s.subtotal,
      s.discountAmount,
      s.taxRate,
      s.taxAmount,
      s.total,
      s.paymentMethod,
      s.cashReceived,
      s.changeDue,
      s.paymentStatus,
      s.paymentReference,
      txnId,
      `hist-idem-${s.id}`,
      s.createdByRole,
      s.createdAt
    );

    if (info.changes > 0) {
      for (const item of s.items) {
        insertItem.run(
          s.id,
          item.productId,
          item.name,
          item.sku,
          item.unitPrice,
          item.costPrice,
          item.quantity,
          item.lineTotal
        );
      }

      const methodNormalized =
        s.paymentMethod === 'UPI' || s.paymentMethod === 'Card' ? s.paymentMethod : 'Cash';
      const provider =
        methodNormalized === 'Cash' ? 'internal_cash' : 'razorpay';

      insertTxn.run(
        txnId,
        `hist-idem-${s.id}`,
        s.invoiceNumber,
        s.id,
        s.customerId,
        methodNormalized,
        provider,
        s.paymentReference,
        s.total,
        methodNormalized === 'Cash' ? 'cash_register' : 'gateway_api',
        s.createdAt,
        s.createdAt
      );
    }
  }
}

function getDefaultLicenseExpiryDate(daysAhead = 365) {
  const target = new Date();
  target.setDate(target.getDate() + daysAhead);
  const y = target.getFullYear();
  const m = String(target.getMonth() + 1).padStart(2, '0');
  const d = String(target.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function seedInitialData() {
  const now = new Date().toISOString();

  const existingLegacy = db.prepare('SELECT * FROM store_settings WHERE id = 1').get();
  const existingSettings = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  const defaultPinHash = existingLegacy?.admin_pin_hash || hashPassword(process.env.DEFAULT_ADMIN_PIN || '1234');
  const defaultExpiry = getDefaultLicenseExpiryDate(365);

  if (!existingSettings) {
    db.prepare(`
      INSERT INTO settings (
        id, store_name, store_address, store_phone, default_tax_rate,
        gst_number, receipt_footer, razorpay_key_id, razorpay_key_secret,
        license_key, license_expiry, admin_pin_hash, updated_at
      ) VALUES (1, ?, ?, ?, ?, ?, ?, '', '', ?, ?, ?, ?)
    `).run(
      existingLegacy?.store_name || DEFAULT_STORE_SETTINGS.storeName,
      existingLegacy?.store_address ?? DEFAULT_STORE_SETTINGS.storeAddress,
      existingLegacy?.store_phone ?? DEFAULT_STORE_SETTINGS.storePhone,
      existingLegacy?.default_tax_rate ?? DEFAULT_STORE_SETTINGS.defaultTaxRate,
      DEFAULT_STORE_SETTINGS.gstNumber,
      DEFAULT_STORE_SETTINGS.receiptFooter,
      'ADITYA-POS-TRIAL-2027',
      defaultExpiry,
      defaultPinHash,
      now
    );
  } else if (!existingSettings.admin_pin_hash) {
    db.prepare('UPDATE settings SET admin_pin_hash = ? WHERE id = 1').run(defaultPinHash);
  }

  if (!existingLegacy) {
    db.prepare(`
      INSERT INTO store_settings (id, store_name, store_address, store_phone, default_tax_rate, admin_pin_hash, updated_at)
      VALUES (1, ?, ?, ?, ?, ?, ?)
    `).run(
      DEFAULT_STORE_SETTINGS.storeName,
      DEFAULT_STORE_SETTINGS.storeAddress,
      DEFAULT_STORE_SETTINGS.storePhone,
      DEFAULT_STORE_SETTINGS.defaultTaxRate,
      defaultPinHash,
      now
    );
  }

  const insertRolePerm = db.prepare(`
    INSERT OR IGNORE INTO role_permissions (role, permission) VALUES (?, ?)
  `);
  for (const [role, perms] of Object.entries(ROLE_DEFAULT_PERMISSIONS)) {
    for (const perm of perms) {
      insertRolePerm.run(role, perm);
    }
  }
  // Customers are restricted to online payments (UPI & Card) only
  db.prepare("DELETE FROM role_permissions WHERE role = 'customer' AND permission = 'payments:cash'").run();

  const insertUser = db.prepare(`
    INSERT OR IGNORE INTO users (id, name, email, phone, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const backfillPhone = db.prepare(`
    UPDATE users SET phone = ? WHERE id = ? AND (phone IS NULL OR phone = '' OR phone LIKE '+1 (555)%')
  `);

  db.prepare("UPDATE payment_transactions SET currency = 'INR' WHERE currency = 'USD'").run();
  db.prepare("UPDATE settings SET store_phone = ? WHERE id = 1 AND store_phone LIKE '+1 (555)%'").run(
    DEFAULT_STORE_SETTINGS.storePhone
  );
  db.prepare("UPDATE store_settings SET store_phone = ? WHERE id = 1 AND store_phone LIKE '+1 (555)%'").run(
    DEFAULT_STORE_SETTINGS.storePhone
  );

  for (const user of INITIAL_USERS) {
    insertUser.run(
      user.id,
      user.name,
      user.email.toLowerCase(),
      user.phone || '',
      hashPassword(user.password),
      user.role,
      user.createdAt || now
    );
    if (user.phone) {
      backfillPhone.run(user.phone, user.id);
    }
  }

  const defaultAdminSeed = INITIAL_USERS.find((u) => u.id === 'user-admin-1');
  if (defaultAdminSeed) {
    const existingAdmin = db.prepare("SELECT id, email FROM users WHERE id = 'user-admin-1'").get();
    if (existingAdmin && existingAdmin.email.toLowerCase() !== defaultAdminSeed.email.toLowerCase()) {
      db.prepare("UPDATE users SET name = ?, email = ?, password_hash = ? WHERE id = 'user-admin-1'").run(
        defaultAdminSeed.name,
        defaultAdminSeed.email.toLowerCase(),
        hashPassword(defaultAdminSeed.password)
      );
      db.prepare("DELETE FROM sessions WHERE user_id = 'user-admin-1'").run();
    }
  }

  const productCount = db.prepare('SELECT COUNT(*) AS count FROM products').get().count;
  if (productCount === 0) {
    const insertProduct = db.prepare(`
      INSERT INTO products (id, name, sku, category, cost_price, price, stock, low_stock_threshold, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of INITIAL_PRODUCTS) {
      insertProduct.run(
        p.id,
        p.name,
        p.sku,
        p.category,
        p.costPrice,
        p.price,
        p.stock,
        p.lowStockThreshold ?? 5,
        now,
        now
      );
    }
  }

  const salesCount = db.prepare('SELECT COUNT(*) AS count FROM sales').get().count;
  if (salesCount === 0) {
    seedHistoricalSales();
  }
}

seedInitialData();

export function getUserPermissions(userId, role) {
  const baseRows = db
    .prepare('SELECT permission FROM role_permissions WHERE role = ?')
    .all(role);
  const permSet = new Set(baseRows.map((r) => r.permission));

  const overrides = db
    .prepare('SELECT permission, granted FROM user_permissions WHERE user_id = ?')
    .all(userId);
  for (const row of overrides) {
    if (row.granted === 1) {
      permSet.add(row.permission);
    } else {
      permSet.delete(row.permission);
    }
  }

  return Array.from(permSet).sort();
}

export function mapUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone || '',
    role: row.role,
    isActive: row.is_active !== 0,
    permissions: getUserPermissions(row.id, row.role),
    createdAt: row.created_at,
  };
}

function mapProduct(row, includeCost = true) {
  if (!row) return null;
  const base = {
    id: row.id,
    name: row.name,
    sku: row.sku,
    category: row.category,
    price: row.price,
    taxRate: row.tax_rate ?? 5,
    stock: row.stock,
    lowStockThreshold: row.low_stock_threshold,
  };
  if (includeCost) {
    base.costPrice = row.cost_price;
  }
  return base;
}

function mapSaleRow(row, items, includeCost = true) {
  return {
    id: row.id,
    invoiceNumber: row.invoice_number,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone || '',
    staffUserId: row.staff_user_id || null,
    staffName: row.staff_name || '',
    shiftId: row.shift_id || null,
    subtotal: row.subtotal,
    discountAmount: row.discount_amount,
    taxRate: row.tax_rate,
    taxAmount: row.tax_amount,
    total: row.total,
    paymentMethod: row.payment_method,
    cashReceived: row.cash_received,
    changeDue: row.change_due,
    status: row.status,
    paymentStatus: row.payment_status || 'Successful',
    paymentReference: row.payment_reference || '',
    transactionId: row.transaction_id || '',
    returnedAmount: row.returned_amount || 0,
    returnedAt: row.returned_at || null,
    createdByRole: row.created_by_role,
    createdAt: row.created_at,
    items: items.map((item) => {
      const mapped = {
        productId: item.product_id,
        name: item.name,
        sku: item.sku,
        unitPrice: item.unit_price,
        quantity: item.quantity,
        returnedQuantity: item.returned_quantity || 0,
        lineTotal: item.line_total,
      };
      if (includeCost) {
        mapped.costPrice = item.cost_price;
      }
      return mapped;
    }),
  };
}

export function mapTransaction(row) {
  if (!row) return null;
  let paymentUrl = '';
  try {
    const gw = JSON.parse(row.gateway_response_json || '{}');
    paymentUrl = gw?.paymentLink?.short_url || '';
  } catch {
    paymentUrl = '';
  }
  return {
    id: row.id,
    idempotencyKey: row.idempotency_key,
    orderReference: row.order_reference,
    saleId: row.sale_id || null,
    userId: row.user_id || null,
    method: row.method,
    provider: row.provider,
    providerOrderId: row.provider_order_id || '',
    providerPaymentId: row.provider_payment_id || '',
    providerQrId: row.provider_qr_id || '',
    paymentReference: row.payment_reference || '',
    amount: row.amount,
    currency: row.currency,
    status: row.status,
    upiId: row.upi_id || '',
    qrCodeUrl: row.qr_code_url || '',
    paymentUrl,
    terminalReaderId: row.terminal_reader_id || '',
    cardBrand: row.card_brand || '',
    cardLast4: row.card_last4 || '',
    failureReason: row.failure_reason || '',
    verifiedVia: row.verified_via || '',
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getStoreSettings() {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  return {
    storeName: row.store_name,
    storeAddress: row.store_address,
    storePhone: row.store_phone,
    defaultTaxRate: row.default_tax_rate,
    gstNumber: row.gst_number || '',
    receiptFooter: row.receipt_footer || '',
  };
}

export function getAdminSettings() {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  return {
    ...getStoreSettings(),
    razorpayKeyId: row.razorpay_key_id || '',
    razorpayKeySecret: row.razorpay_key_secret || '',
    licenseKey: row.license_key || '',
    licenseExpiry: row.license_expiry || '',
    hasEnvRazorpayFallback: Boolean(
      process.env.RAZORPAY_KEY_ID?.trim() && process.env.RAZORPAY_KEY_SECRET?.trim()
    ),
    usingDatabaseRazorpay: Boolean(
      row.razorpay_key_id?.trim() && row.razorpay_key_secret?.trim()
    ),
  };
}

export function getActiveRazorpayCredentials() {
  const row = db
    .prepare('SELECT razorpay_key_id, razorpay_key_secret FROM settings WHERE id = 1')
    .get();
  const dbKeyId = row?.razorpay_key_id?.trim() || '';
  const dbKeySecret = row?.razorpay_key_secret?.trim() || '';
  const envKeyId = process.env.RAZORPAY_KEY_ID?.trim() || '';
  const envKeySecret = process.env.RAZORPAY_KEY_SECRET?.trim() || '';

  if (dbKeyId && dbKeySecret) {
    return { keyId: dbKeyId, keySecret: dbKeySecret, source: 'database' };
  }
  return {
    keyId: dbKeyId || envKeyId,
    keySecret: dbKeySecret || envKeySecret,
    source: envKeyId && envKeySecret ? 'env' : 'none',
  };
}

export function updateStoreSettings(payload = {}) {
  const row = db.prepare('SELECT * FROM settings WHERE id = 1').get();
  const next = {
    storeName:
      String(payload.storeName ?? row.store_name).trim() || row.store_name,
    storeAddress: String(payload.storeAddress ?? row.store_address).trim(),
    storePhone: String(payload.storePhone ?? row.store_phone).trim(),
    defaultTaxRate: Math.max(
      0,
      Number(payload.defaultTaxRate ?? row.default_tax_rate) || 0
    ),
    gstNumber: String(payload.gstNumber ?? row.gst_number ?? '').trim().toUpperCase(),
    receiptFooter: String(payload.receiptFooter ?? row.receipt_footer ?? '').trim(),
    razorpayKeyId:
      payload.razorpayKeyId !== undefined
        ? String(payload.razorpayKeyId).trim()
        : row.razorpay_key_id || '',
    razorpayKeySecret:
      payload.razorpayKeySecret !== undefined
        ? String(payload.razorpayKeySecret).trim()
        : row.razorpay_key_secret || '',
  };

  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE settings
    SET store_name = ?,
        store_address = ?,
        store_phone = ?,
        default_tax_rate = ?,
        gst_number = ?,
        receipt_footer = ?,
        razorpay_key_id = ?,
        razorpay_key_secret = ?,
        updated_at = ?
    WHERE id = 1
  `).run(
    next.storeName,
    next.storeAddress,
    next.storePhone,
    next.defaultTaxRate,
    next.gstNumber,
    next.receiptFooter,
    next.razorpayKeyId,
    next.razorpayKeySecret,
    nowIso
  );

  db.prepare(`
    UPDATE store_settings
    SET store_name = ?, store_address = ?, store_phone = ?, default_tax_rate = ?, updated_at = ?
    WHERE id = 1
  `).run(next.storeName, next.storeAddress, next.storePhone, next.defaultTaxRate, nowIso);

  return getAdminSettings();
}

export function getLicenseStatus() {
  const row = db
    .prepare('SELECT license_key, license_expiry FROM settings WHERE id = 1')
    .get();
  const licenseKey = row?.license_key || '';
  const licenseExpiry = row?.license_expiry || '';

  if (!licenseExpiry) {
    return {
      licenseKey,
      licenseExpiry,
      daysRemaining: 365,
      status: 'active',
      isExpired: false,
      isExpiringSoon: false,
    };
  }

  const now = new Date();
  const todayMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const [y, m, d] = licenseExpiry.split('-').map((v) => Number.parseInt(v, 10));
  const expiryDate =
    Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)
      ? new Date(y, m - 1, d)
      : new Date(licenseExpiry);

  const diffMs = expiryDate.getTime() - todayMidnight.getTime();
  const daysRemaining = Math.floor(diffMs / (24 * 60 * 60 * 1000));
  const isExpired = Number.isFinite(daysRemaining) && daysRemaining < 0;
  const isExpiringSoon = !isExpired && Number.isFinite(daysRemaining) && daysRemaining <= 7;

  return {
    licenseKey,
    licenseExpiry,
    daysRemaining,
    status: isExpired ? 'expired' : isExpiringSoon ? 'warning' : 'active',
    isExpired,
    isExpiringSoon,
  };
}

export function renewLicense(rawKey) {
  const verification = verifyLicenseKey(rawKey);
  if (!verification.valid) {
    const err = new Error(INVALID_LICENSE_MESSAGE);
    err.status = 400;
    throw err;
  }

  const { key, plan, days: daysToAdd } = verification;

  return runInTransaction(() => {
    const alreadyUsed = db
      .prepare('SELECT license_key FROM used_license_keys WHERE license_key = ?')
      .get(key);
    const currentRow = db
      .prepare('SELECT license_key, license_expiry FROM settings WHERE id = 1')
      .get();

    if (alreadyUsed || currentRow?.license_key === key) {
      const err = new Error(
        'This license key has already been used. Please contact support for a valid renewal key.'
      );
      err.status = 409;
      throw err;
    }

    const currentStatus = getLicenseStatus();
    const baseDate = new Date();
    if (!currentStatus.isExpired && currentStatus.licenseExpiry) {
      const [y, m, d] = currentStatus.licenseExpiry
        .split('-')
        .map((v) => Number.parseInt(v, 10));
      if (Number.isFinite(y) && Number.isFinite(m) && Number.isFinite(d)) {
        const existingDate = new Date(y, m - 1, d);
        if (existingDate > baseDate) {
          baseDate.setTime(existingDate.getTime());
        }
      }
    }
    baseDate.setDate(baseDate.getDate() + daysToAdd);

    const y = baseDate.getFullYear();
    const m = String(baseDate.getMonth() + 1).padStart(2, '0');
    const d = String(baseDate.getDate()).padStart(2, '0');
    const nextExpiry = `${y}-${m}-${d}`;
    const nowIso = new Date().toISOString();

    db.prepare(
      'INSERT INTO used_license_keys (license_key, plan, days_added, new_expiry, redeemed_at) VALUES (?, ?, ?, ?, ?)'
    ).run(key, plan, daysToAdd, nextExpiry, nowIso);

    db.prepare(
      'UPDATE settings SET license_key = ?, license_expiry = ?, updated_at = ? WHERE id = 1'
    ).run(key, nextExpiry, nowIso);

    return getLicenseStatus();
  });
}

export function changeAdminPassword({ userId, currentPassword, newPassword }) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user || user.role !== 'admin') {
    const err = new Error('Admin user not found.');
    err.status = 404;
    throw err;
  }
  if (!verifyPassword(String(currentPassword || ''), user.password_hash)) {
    const err = new Error('Current password is incorrect.');
    err.status = 403;
    throw err;
  }
  if (!newPassword || String(newPassword).length < 4) {
    const err = new Error('New password must be at least 4 characters long.');
    err.status = 400;
    throw err;
  }
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(String(newPassword)),
    userId
  );
  return { ok: true };
}

export function checkpointWalForBackup() {
  db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
  return DB_PATH;
}

export function findUserByEmail(email) {
  return db.prepare('SELECT * FROM users WHERE email = ?').get(String(email).trim().toLowerCase());
}

export function createUser({ name, email, password, phone = '' }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const id = `user-${crypto.randomUUID()}`;
  const now = new Date().toISOString();

  // Public self-registration always creates a customer account;
  // Admin privileges are never granted from client registration input.
  db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, ?, 'customer', ?)
  `).run(id, name.trim(), normalizedEmail, String(phone || '').trim(), hashPassword(password), now);

  return mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}

export function createSession(userId) {
  const token = crypto.randomBytes(32).toString('hex');
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  db.prepare(`
    INSERT INTO sessions (token, user_id, created_at, expires_at)
    VALUES (?, ?, ?, ?)
  `).run(token, userId, now.toISOString(), expires.toISOString());
  return token;
}

export function getUserBySessionToken(token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ? AND s.expires_at > ? AND u.is_active = 1
  `).get(token, new Date().toISOString());
  return mapUser(row);
}

export function deleteSession(token) {
  if (!token) return;
  db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
}

export function listProducts(includeCost = true) {
  const rows = db.prepare('SELECT * FROM products ORDER BY rowid DESC').all();
  return rows.map((row) => mapProduct(row, includeCost));
}

export function createProduct(data) {
  const id = `prod-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const sku = String(data.sku).trim().toUpperCase();
  const taxRate = Math.max(0, Number(data.taxRate ?? 5) || 0);
  db.prepare(`
    INSERT INTO products (id, name, sku, category, cost_price, price, tax_rate, stock, low_stock_threshold, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    String(data.name).trim(),
    sku,
    String(data.category || 'General').trim(),
    Math.max(0, roundCurrency(data.costPrice)),
    roundCurrency(data.price),
    taxRate,
    Math.max(0, Number.parseInt(data.stock, 10) || 0),
    Math.max(0, Number.parseInt(data.lowStockThreshold, 10) || 5),
    now,
    now
  );
  return mapProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id), true);
}

export function updateProduct(id, data) {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return null;

  const sku = String(data.sku).trim().toUpperCase();
  const taxRate = Math.max(0, Number(data.taxRate ?? existing.tax_rate ?? 5) || 0);
  db.prepare(`
    UPDATE products
    SET name = ?, sku = ?, category = ?, cost_price = ?, price = ?, tax_rate = ?, stock = ?, low_stock_threshold = ?, updated_at = ?
    WHERE id = ?
  `).run(
    String(data.name).trim(),
    sku,
    String(data.category || 'General').trim(),
    Math.max(0, roundCurrency(data.costPrice)),
    roundCurrency(data.price),
    taxRate,
    Math.max(0, Number.parseInt(data.stock, 10) || 0),
    Math.max(0, Number.parseInt(data.lowStockThreshold, 10) || 5),
    new Date().toISOString(),
    id
  );
  return mapProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id), true);
}

export function adjustProductStock(id, delta) {
  const existing = db.prepare('SELECT * FROM products WHERE id = ?').get(id);
  if (!existing) return null;
  const nextStock = Math.max(0, existing.stock + Number.parseInt(delta, 10));
  db.prepare('UPDATE products SET stock = ?, updated_at = ? WHERE id = ?').run(
    nextStock,
    new Date().toISOString(),
    id
  );
  return mapProduct(db.prepare('SELECT * FROM products WHERE id = ?').get(id), true);
}

export function deleteProduct(id) {
  const info = db.prepare('DELETE FROM products WHERE id = ?').run(id);
  return info.changes > 0;
}

export function verifyAdminPin(pin) {
  const row = db.prepare('SELECT admin_pin_hash FROM settings WHERE id = 1').get();
  if (!row || !row.admin_pin_hash) return false;
  return verifyPassword(String(pin || '').trim(), row.admin_pin_hash);
}

export function updateAdminPin(newPin) {
  const cleaned = String(newPin || '').trim();
  if (cleaned.length < 4) {
    const err = new Error('Admin Security PIN must be at least 4 digits/characters.');
    err.status = 400;
    throw err;
  }
  const hashed = hashPassword(cleaned);
  const nowIso = new Date().toISOString();
  db.prepare('UPDATE settings SET admin_pin_hash = ?, updated_at = ? WHERE id = 1').run(
    hashed,
    nowIso
  );
  db.prepare('UPDATE store_settings SET admin_pin_hash = ?, updated_at = ? WHERE id = 1').run(
    hashed,
    nowIso
  );
  return { ok: true };
}

export function computeValidatedOrder({ user, payload }) {
  const itemsInput = Array.isArray(payload.items) ? payload.items : [];
  if (itemsInput.length === 0) {
    const err = new Error('Cart must contain at least one item.');
    err.status = 400;
    throw err;
  }

  const settings = getStoreSettings();
  const isAdmin = user.role === 'admin';
  const isExecutive = user.role === 'executive';
  const isPosOperator = isAdmin || isExecutive;

  let activeShiftId = null;
  if (isExecutive) {
    const openShift = getOpenShift(user.id);
    if (!openShift) {
      const err = new Error('Please start your shift with Opening Cash before generating bills.');
      err.status = 409;
      throw err;
    }
    activeShiftId = openShift.id;
  }

  const hydratedItems = [];
  let subtotal = 0;

  for (const line of itemsInput) {
    const qty = Number.parseInt(line.quantity, 10);
    if (!Number.isFinite(qty) || qty <= 0) {
      const err = new Error('Invalid item quantity.');
      err.status = 400;
      throw err;
    }

    const product = db.prepare('SELECT * FROM products WHERE id = ?').get(line.productId);
    if (!product) {
      const err = new Error(`Product not found (${line.productId}).`);
      err.status = 404;
      throw err;
    }
    if (product.stock < qty) {
      const err = new Error(`Insufficient stock for ${product.name} (${product.stock} available).`);
      err.status = 409;
      throw err;
    }

    const lineTotal = roundCurrency(product.price * qty);
    subtotal = roundCurrency(subtotal + lineTotal);

    hydratedItems.push({
      productId: product.id,
      name: product.name,
      sku: product.sku,
      unitPrice: product.price,
      costPrice: product.cost_price,
      quantity: qty,
      lineTotal,
    });
  }

  let discountAmount = 0;
  if (isAdmin) {
    discountAmount = roundCurrency(
      Math.min(subtotal, Math.max(0, Number(payload.discountAmount) || 0))
    );
  } else if (isExecutive) {
    discountAmount = roundCurrency(
      Math.min(subtotal, Math.max(0, Number(payload.discountAmount) || 0))
    );
    const maxSelfDiscount = roundCurrency(subtotal * 0.1);
    if (discountAmount > maxSelfDiscount + 0.01) {
      if (!verifyAdminPin(payload.adminPin)) {
        const err = new Error(
          'Discount exceeds 10% limit. Valid Admin Security PIN is required.'
        );
        err.status = 403;
        throw err;
      }
    }
  }

  const taxableBase = roundCurrency(Math.max(0, subtotal - discountAmount));
  const taxRate = isAdmin
    ? Math.max(0, Number(payload.taxRate ?? settings.defaultTaxRate) || 0)
    : settings.defaultTaxRate;
  const taxAmount = roundCurrency((taxableBase * taxRate) / 100);
  const total = roundCurrency(taxableBase + taxAmount);

  const customerId = isPosOperator ? payload.customerId || null : user.id;
  const customerName = isPosOperator
    ? String(payload.customerName || 'Walk-in Customer').trim() || 'Walk-in Customer'
    : user.name;
  const customerEmail = isPosOperator ? payload.customerEmail || null : user.email;
  const customerPhone = isPosOperator
    ? String(payload.customerPhone || '').trim()
    : user.phone || '';

  return {
    items: hydratedItems,
    subtotal,
    discountAmount,
    taxRate,
    taxAmount,
    total,
    customerId,
    customerName,
    customerEmail,
    customerPhone,
    staffUserId: isPosOperator ? user.id : null,
    staffName: isPosOperator ? user.name : '',
    shiftId: activeShiftId,
    createdByRole: user.role,
  };
}

function generateNextInvoiceNumber(now = new Date()) {
  const todayPrefix = `INV-${getLocalDateCompact(now)}-`;
  const row = db
    .prepare('SELECT invoice_number FROM sales WHERE invoice_number LIKE ? ORDER BY invoice_number DESC LIMIT 1')
    .get(`${todayPrefix}%`);
  const lastSeq = row ? Number.parseInt(row.invoice_number.slice(todayPrefix.length), 10) || 0 : 0;
  return `${todayPrefix}${String(lastSeq + 1).padStart(4, '0')}`;
}

export function getSaleById(saleId, includeCost = true) {
  const row = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
  if (!row) return null;
  const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
  return mapSaleRow(row, items, includeCost);
}

export function findTransactionByIdempotencyKey(idempotencyKey) {
  if (!idempotencyKey) return null;
  const row = db
    .prepare('SELECT * FROM payment_transactions WHERE idempotency_key = ?')
    .get(String(idempotencyKey));
  return mapTransaction(row);
}

export function getTransactionById(transactionId) {
  const row = db
    .prepare('SELECT * FROM payment_transactions WHERE id = ?')
    .get(transactionId);
  return row ? { raw: row, mapped: mapTransaction(row) } : null;
}

export function findTransactionByProviderIds({ providerOrderId, providerQrId }) {
  if (providerQrId) {
    const byQr = db
      .prepare('SELECT * FROM payment_transactions WHERE provider_qr_id = ?')
      .get(providerQrId);
    if (byQr) return byQr;
  }
  if (providerOrderId) {
    const byOrder = db
      .prepare('SELECT * FROM payment_transactions WHERE provider_order_id = ?')
      .get(providerOrderId);
    if (byOrder) return byOrder;
  }
  return null;
}

export function listTransactions({ userId = null } = {}) {
  const rows = userId
    ? db
        .prepare('SELECT * FROM payment_transactions WHERE user_id = ? ORDER BY created_at DESC')
        .all(userId)
    : db.prepare('SELECT * FROM payment_transactions ORDER BY created_at DESC').all();
  return rows.map(mapTransaction);
}

export function createCashPaymentAtomic({ user, payload, idempotencyKey }) {
  return runInTransaction(() => {
    const existingTxn = db
      .prepare('SELECT * FROM payment_transactions WHERE idempotency_key = ?')
      .get(idempotencyKey);
    if (existingTxn) {
      const existingSale = existingTxn.sale_id
        ? getSaleById(existingTxn.sale_id, user.role === 'admin')
        : null;
      return { transaction: mapTransaction(existingTxn), sale: existingSale, deduplicated: true };
    }

    const order = computeValidatedOrder({ user, payload });
    const cashReceived = roundCurrency(payload.cashReceived);
    if (cashReceived < order.total) {
      const err = new Error('Cash received is less than bill total.');
      err.status = 400;
      throw err;
    }

    const changeDue = roundCurrency(Math.max(0, cashReceived - order.total));
    const now = new Date();
    const nowIso = now.toISOString();
    const invoiceNumber = generateNextInvoiceNumber(now);
    const saleId = `sale-${crypto.randomUUID().slice(0, 8)}`;
    const txnId = `TXN-${crypto.randomUUID().slice(0, 10).toUpperCase()}`;
    const paymentReference = `CASH-${invoiceNumber}`;

    db.prepare(`
      INSERT INTO sales (
        id, invoice_number, customer_id, customer_name, customer_email, customer_phone,
        staff_user_id, staff_name, shift_id,
        subtotal, discount_amount, tax_rate, tax_amount, total,
        payment_method, cash_received, change_due, status,
        payment_status, payment_reference, transaction_id, idempotency_key,
        created_by_role, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Cash', ?, ?, 'Completed', 'Successful', ?, ?, ?, ?, ?)
    `).run(
      saleId,
      invoiceNumber,
      order.customerId,
      order.customerName,
      order.customerEmail,
      order.customerPhone || '',
      order.staffUserId || null,
      order.staffName || '',
      order.shiftId || null,
      order.subtotal,
      order.discountAmount,
      order.taxRate,
      order.taxAmount,
      order.total,
      cashReceived,
      changeDue,
      paymentReference,
      txnId,
      idempotencyKey,
      order.createdByRole,
      nowIso
    );

    const insertItem = db.prepare(`
      INSERT INTO sale_items (sale_id, product_id, name, sku, unit_price, cost_price, quantity, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const deductStock = db.prepare(`
      UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ?
    `);

    for (const item of order.items) {
      insertItem.run(
        saleId,
        item.productId,
        item.name,
        item.sku,
        item.unitPrice,
        item.costPrice,
        item.quantity,
        item.lineTotal
      );
      deductStock.run(item.quantity, nowIso, item.productId);
    }

    db.prepare(`
      INSERT INTO payment_transactions (
        id, idempotency_key, order_reference, sale_id, user_id,
        method, provider, payment_reference, amount, currency,
        status, verified_via, order_payload_json, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, 'Cash', 'internal_cash', ?, ?, 'INR', 'Successful', 'cash_register', ?, ?, ?)
    `).run(
      txnId,
      idempotencyKey,
      invoiceNumber,
      saleId,
      user.id,
      paymentReference,
      order.total,
      JSON.stringify(order),
      nowIso,
      nowIso
    );

    return {
      transaction: mapTransaction(
        db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(txnId)
      ),
      sale: getSaleById(saleId, user.role === 'admin'),
      deduplicated: false,
    };
  });
}

export function createPendingGatewayTransaction({
  id,
  idempotencyKey,
  orderReference,
  userId,
  method,
  provider,
  providerOrderId = '',
  providerQrId = '',
  paymentReference = '',
  amount,
  currency,
  upiId = '',
  qrCodeUrl = '',
  terminalReaderId = '',
  orderPayload,
  gatewayResponse = {},
}) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    INSERT INTO payment_transactions (
      id, idempotency_key, order_reference, user_id,
      method, provider, provider_order_id, provider_qr_id, payment_reference,
      amount, currency, status, upi_id, qr_code_url, terminal_reader_id,
      verified_via, order_payload_json, gateway_response_json, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'Pending', ?, ?, ?, 'gateway_initiated', ?, ?, ?, ?)
  `).run(
    id,
    idempotencyKey,
    orderReference,
    userId,
    method,
    provider,
    providerOrderId,
    providerQrId,
    paymentReference,
    amount,
    currency,
    upiId,
    qrCodeUrl,
    terminalReaderId,
    JSON.stringify(orderPayload),
    JSON.stringify(gatewayResponse),
    nowIso,
    nowIso
  );

  return mapTransaction(db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(id));
}

export function finalizePaidTransactionAtomic({
  transactionId,
  providerPaymentId = '',
  paymentReference = '',
  cardBrand = '',
  cardLast4 = '',
  verifiedVia = 'gateway_api',
  gatewayResponse = {},
}) {
  return runInTransaction(() => {
    const txn = db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(transactionId);
    if (!txn) return null;

    if (txn.status === 'Successful' && txn.sale_id) {
      return {
        transaction: mapTransaction(txn),
        sale: getSaleById(txn.sale_id, true),
        deduplicated: true,
      };
    }

    const order = JSON.parse(txn.order_payload_json || '{}');
    const items = Array.isArray(order.items) ? order.items : [];
    const now = new Date();
    const nowIso = now.toISOString();

    for (const item of items) {
      const product = db.prepare('SELECT stock, name FROM products WHERE id = ?').get(item.productId);
      if (!product || product.stock < item.quantity) {
        const reason = `Insufficient stock for ${item.name} during payment capture.`;
        db.prepare(`
          UPDATE payment_transactions
          SET status = 'Failed', failure_reason = ?, verified_via = ?, updated_at = ?
          WHERE id = ?
        `).run(reason, verifiedVia, nowIso, transactionId);
        const err = new Error(reason);
        err.status = 409;
        throw err;
      }
    }

    const invoiceNumber = generateNextInvoiceNumber(now);
    const saleId = `sale-${crypto.randomUUID().slice(0, 8)}`;
    const resolvedReference =
      paymentReference || providerPaymentId || txn.payment_reference || txn.order_reference;

    db.prepare(`
      INSERT INTO sales (
        id, invoice_number, customer_id, customer_name, customer_email, customer_phone,
        staff_user_id, staff_name, shift_id,
        subtotal, discount_amount, tax_rate, tax_amount, total,
        payment_method, cash_received, change_due, status,
        payment_status, payment_reference, transaction_id, idempotency_key,
        created_by_role, created_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 'Completed', 'Successful', ?, ?, ?, ?, ?)
    `).run(
      saleId,
      invoiceNumber,
      order.customerId || null,
      order.customerName || 'Walk-in Customer',
      order.customerEmail || null,
      order.customerPhone || '',
      order.staffUserId || null,
      order.staffName || '',
      order.shiftId || null,
      order.subtotal,
      order.discountAmount || 0,
      order.taxRate || 0,
      order.taxAmount || 0,
      order.total,
      txn.method,
      order.total,
      resolvedReference,
      txn.id,
      txn.idempotency_key,
      order.createdByRole || 'customer',
      nowIso
    );

    const insertItem = db.prepare(`
      INSERT INTO sale_items (sale_id, product_id, name, sku, unit_price, cost_price, quantity, line_total)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    const deductStock = db.prepare(`
      UPDATE products SET stock = stock - ?, updated_at = ? WHERE id = ?
    `);

    for (const item of items) {
      insertItem.run(
        saleId,
        item.productId,
        item.name,
        item.sku,
        item.unitPrice,
        item.costPrice || 0,
        item.quantity,
        item.lineTotal
      );
      deductStock.run(item.quantity, nowIso, item.productId);
    }

    db.prepare(`
      UPDATE payment_transactions
      SET sale_id = ?,
          order_reference = ?,
          provider_payment_id = COALESCE(NULLIF(?, ''), provider_payment_id),
          payment_reference = ?,
          card_brand = COALESCE(NULLIF(?, ''), card_brand),
          card_last4 = COALESCE(NULLIF(?, ''), card_last4),
          status = 'Successful',
          verified_via = ?,
          gateway_response_json = ?,
          updated_at = ?
      WHERE id = ?
    `).run(
      saleId,
      invoiceNumber,
      providerPaymentId,
      resolvedReference,
      cardBrand,
      cardLast4,
      verifiedVia,
      JSON.stringify(gatewayResponse),
      nowIso,
      transactionId
    );

    return {
      transaction: mapTransaction(
        db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(transactionId)
      ),
      sale: getSaleById(saleId, true),
      deduplicated: false,
    };
  });
}

export function updateTransactionTerminalStatus({
  transactionId,
  status,
  failureReason = '',
  verifiedVia = 'gateway_api',
  gatewayResponse = {},
}) {
  const nowIso = new Date().toISOString();
  db.prepare(`
    UPDATE payment_transactions
    SET status = ?, failure_reason = ?, verified_via = ?, gateway_response_json = ?, updated_at = ?
    WHERE id = ? AND status = 'Pending'
  `).run(
    status,
    failureReason,
    verifiedVia,
    JSON.stringify(gatewayResponse),
    nowIso,
    transactionId
  );
  return mapTransaction(db.prepare('SELECT * FROM payment_transactions WHERE id = ?').get(transactionId));
}

export function listSales({
  customerId = null,
  customerEmail = null,
  staffUserId = null,
  includeCost = true,
} = {}) {
  let saleRows;
  if (staffUserId) {
    saleRows = db
      .prepare('SELECT * FROM sales WHERE staff_user_id = ? ORDER BY created_at DESC')
      .all(staffUserId);
  } else if (customerId || customerEmail) {
    saleRows = db
      .prepare(
        `SELECT * FROM sales
         WHERE customer_id = ? OR LOWER(customer_email) = LOWER(?)
         ORDER BY created_at DESC`
      )
      .all(customerId || '', customerEmail || '');
  } else {
    saleRows = db.prepare('SELECT * FROM sales ORDER BY created_at DESC').all();
  }

  if (saleRows.length === 0) return [];

  const getItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?');
  return saleRows.map((row) => mapSaleRow(row, getItems.all(row.id), includeCost));
}

export function returnOrVoidSaleAtomic({ saleId, returnItems = null }) {
  return runInTransaction(() => {
    const sale = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    if (!sale) return null;
    if (sale.status === 'Voided' || sale.status === 'Returned') {
      const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
      return mapSaleRow(sale, items, true);
    }

    const items = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
    const now = new Date().toISOString();
    const restoreStock = db.prepare(
      'UPDATE products SET stock = stock + ?, updated_at = ? WHERE id = ?'
    );
    const updateItemReturn = db.prepare(
      'UPDATE sale_items SET returned_quantity = ? WHERE id = ?'
    );

    if (!Array.isArray(returnItems) || returnItems.length === 0) {
      // Full bill void
      for (const item of items) {
        const remainingQty = Math.max(0, item.quantity - (item.returned_quantity || 0));
        if (item.product_id && remainingQty > 0) {
          restoreStock.run(remainingQty, now, item.product_id);
        }
        updateItemReturn.run(item.quantity, item.id);
      }

      db.prepare(
        "UPDATE sales SET status = 'Voided', payment_status = 'Cancelled', returned_amount = total, returned_at = ? WHERE id = ?"
      ).run(now, saleId);
      if (sale.transaction_id) {
        db.prepare(
          "UPDATE payment_transactions SET status = 'Cancelled', updated_at = ? WHERE id = ?"
        ).run(now, sale.transaction_id);
      }
    } else {
      // Partial or full item return
      const qtyMap = {};
      for (const r of returnItems) {
        const q = Number.parseInt(r.quantity, 10);
        if (r.productId && Number.isFinite(q) && q > 0) {
          qtyMap[r.productId] = (qtyMap[r.productId] || 0) + q;
        }
      }

      let returnedSubtotal = 0;
      let totalRemainingUnits = 0;

      for (const item of items) {
        const alreadyReturned = item.returned_quantity || 0;
        const returnable = Math.max(0, item.quantity - alreadyReturned);
        const requested = Math.min(returnable, qtyMap[item.product_id] || 0);

        if (requested > 0) {
          if (item.product_id) {
            restoreStock.run(requested, now, item.product_id);
          }
          updateItemReturn.run(alreadyReturned + requested, item.id);
          returnedSubtotal = roundCurrency(returnedSubtotal + item.unit_price * requested);
        }
        totalRemainingUnits += Math.max(0, returnable - requested);
      }

      if (returnedSubtotal <= 0) {
        const err = new Error('Select at least 1 valid item quantity to return.');
        err.status = 400;
        throw err;
      }

      const ratio = sale.subtotal > 0 ? Math.min(1, returnedSubtotal / sale.subtotal) : 1;
      const refundIncrement = roundCurrency(sale.total * ratio);
      const nextReturnedAmount = roundCurrency(
        Math.min(sale.total, (sale.returned_amount || 0) + refundIncrement)
      );
      const nextStatus = totalRemainingUnits === 0 ? 'Returned' : 'Partially Returned';

      db.prepare(
        'UPDATE sales SET status = ?, returned_amount = ?, returned_at = ? WHERE id = ?'
      ).run(nextStatus, nextReturnedAmount, now, saleId);
    }

    const updated = db.prepare('SELECT * FROM sales WHERE id = ?').get(saleId);
    const updatedItems = db.prepare('SELECT * FROM sale_items WHERE sale_id = ?').all(saleId);
    return mapSaleRow(updated, updatedItems, true);
  });
}

export function voidSaleAtomic(saleId) {
  return returnOrVoidSaleAtomic({ saleId, returnItems: null });
}

// Shift Management (Opening / Closing Cash Drawer)
function mapShift(row) {
  if (!row) return null;
  return {
    id: row.id,
    userId: row.user_id,
    userName: row.user_name,
    openingCash: roundCurrency(row.opening_cash),
    closingCash: row.closing_cash !== null && row.closing_cash !== undefined ? roundCurrency(row.closing_cash) : null,
    expectedCash: roundCurrency(row.expected_cash),
    cashCollected: roundCurrency(row.cash_collected),
    onlineCollected: roundCurrency(row.online_collected),
    billsCount: row.bills_count || 0,
    status: row.status,
    openedAt: row.opened_at,
    closedAt: row.closed_at || null,
  };
}

export function getShiftLiveStats(shiftRow) {
  if (!shiftRow) return null;
  if (shiftRow.status === 'closed') {
    return mapShift(shiftRow);
  }
  const agg = db
    .prepare(
      `SELECT
        COUNT(*) AS bills_count,
        COALESCE(SUM(CASE WHEN payment_method = 'Cash' THEN (total - COALESCE(returned_amount, 0)) ELSE 0 END), 0) AS cash_collected,
        COALESCE(SUM(CASE WHEN payment_method != 'Cash' THEN (total - COALESCE(returned_amount, 0)) ELSE 0 END), 0) AS online_collected
      FROM sales
      WHERE shift_id = ? AND status != 'Voided'`
    )
    .get(shiftRow.id);

  const cashCollected = roundCurrency(agg?.cash_collected || 0);
  const onlineCollected = roundCurrency(agg?.online_collected || 0);
  const expectedCash = roundCurrency(shiftRow.opening_cash + cashCollected);

  return {
    ...mapShift(shiftRow),
    billsCount: agg?.bills_count || 0,
    cashCollected,
    onlineCollected,
    expectedCash,
  };
}

export function getOpenShift(userId) {
  const row = db
    .prepare("SELECT * FROM shifts WHERE user_id = ? AND status = 'open' ORDER BY opened_at DESC LIMIT 1")
    .get(userId);
  return getShiftLiveStats(row);
}

export function openShift({ userId, userName, openingCash }) {
  const existing = getOpenShift(userId);
  if (existing) return existing;

  const amount = Math.max(0, roundCurrency(openingCash));
  const id = `shift-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO shifts (id, user_id, user_name, opening_cash, expected_cash, status, opened_at)
    VALUES (?, ?, ?, ?, ?, 'open', ?)
  `).run(id, userId, userName, amount, amount, now);

  return getOpenShift(userId);
}

export function closeShift({ shiftId, userId, closingCash }) {
  const row = db
    .prepare("SELECT * FROM shifts WHERE id = ? AND user_id = ? AND status = 'open'")
    .get(shiftId, userId);
  if (!row) {
    const err = new Error('No active open shift found to close.');
    err.status = 404;
    throw err;
  }

  const live = getShiftLiveStats(row);
  const finalClosing = Math.max(0, roundCurrency(closingCash));
  const now = new Date().toISOString();

  db.prepare(`
    UPDATE shifts
    SET closing_cash = ?,
        expected_cash = ?,
        cash_collected = ?,
        online_collected = ?,
        bills_count = ?,
        status = 'closed',
        closed_at = ?
    WHERE id = ?
  `).run(
    finalClosing,
    live.expectedCash,
    live.cashCollected,
    live.onlineCollected,
    live.billsCount,
    now,
    shiftId
  );

  return mapShift(db.prepare('SELECT * FROM shifts WHERE id = ?').get(shiftId));
}

// Held / Parked Bills
export function listHeldBills(userId) {
  const rows = db
    .prepare('SELECT * FROM held_bills WHERE user_id = ? ORDER BY created_at DESC')
    .all(userId);
  return rows.map((row) => ({
    id: row.id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    items: JSON.parse(row.cart_json || '[]'),
    discountType: row.discount_type,
    discountValue: row.discount_value,
    notes: row.notes,
    createdAt: row.created_at,
  }));
}

export function createHeldBill({
  userId,
  customerName = 'Walk-in Customer',
  customerPhone = '',
  items = [],
  discountType = 'percent',
  discountValue = '',
  notes = '',
}) {
  if (!Array.isArray(items) || items.length === 0) {
    const err = new Error('Add at least one item before holding a bill.');
    err.status = 400;
    throw err;
  }
  const id = `hold-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO held_bills (id, user_id, customer_name, customer_phone, cart_json, discount_type, discount_value, notes, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    id,
    userId,
    String(customerName || 'Walk-in Customer').trim() || 'Walk-in Customer',
    String(customerPhone || '').trim(),
    JSON.stringify(items),
    discountType === 'fixed' ? 'fixed' : 'percent',
    String(discountValue || ''),
    String(notes || '').trim(),
    now
  );

  return listHeldBills(userId).find((b) => b.id === id);
}

export function deleteHeldBill(id, userId) {
  const info = db
    .prepare('DELETE FROM held_bills WHERE id = ? AND user_id = ?')
    .run(id, userId);
  return info.changes > 0;
}

// Staff Management & Cash Reconciliation (Admin Only)
export function listStaffAccounts() {
  const rows = db
    .prepare("SELECT * FROM users WHERE role = 'executive' ORDER BY created_at DESC")
    .all();
  return rows.map((row) => {
    const openShift = getOpenShift(row.id);
    return {
      ...mapUser(row),
      hasOpenShift: Boolean(openShift),
    };
  });
}

export function createStaffAccount({ name, email, password, phone = '' }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const id = `user-exec-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();

  db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, is_active, created_at)
    VALUES (?, ?, ?, ?, ?, 'executive', 1, ?)
  `).run(
    id,
    String(name).trim(),
    normalizedEmail,
    String(phone || '').trim(),
    hashPassword(password),
    now
  );

  return mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(id));
}

export function setStaffActiveStatus(userId, isActive) {
  const user = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'executive'").get(userId);
  if (!user) return null;

  const flag = isActive ? 1 : 0;
  db.prepare('UPDATE users SET is_active = ? WHERE id = ?').run(flag, userId);
  if (flag === 0) {
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }
  return mapUser(db.prepare('SELECT * FROM users WHERE id = ?').get(userId));
}

export function resetStaffPassword(userId, newPassword) {
  const user = db.prepare("SELECT * FROM users WHERE id = ? AND role = 'executive'").get(userId);
  if (!user) return null;
  db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(
    hashPassword(newPassword),
    userId
  );
  return { ok: true };
}

export function getStaffReconciliationReport(datePrefix = '') {
  const prefix = String(datePrefix || '').trim();
  const staffRows = db
    .prepare("SELECT id, name, email, role, is_active FROM users WHERE role IN ('executive', 'admin') ORDER BY role DESC, name COLLATE NOCASE ASC")
    .all();

  const shiftRows = prefix
    ? db
        .prepare('SELECT * FROM shifts WHERE substr(opened_at, 1, 10) = ? ORDER BY opened_at DESC')
        .all(prefix)
    : db.prepare('SELECT * FROM shifts ORDER BY opened_at DESC').all();

  const shiftReport = shiftRows.map((row) => {
    const stats = getShiftLiveStats(row);
    const variance =
      stats.closingCash !== null
        ? roundCurrency(stats.closingCash - stats.expectedCash)
        : null;
    return {
      ...stats,
      variance,
    };
  });

  const staffSummary = staffRows.map((staff) => {
    const salesAgg = prefix
      ? db
          .prepare(
            `SELECT
              COUNT(*) AS bills_count,
              COALESCE(SUM(CASE WHEN payment_method = 'Cash' THEN (total - COALESCE(returned_amount, 0)) ELSE 0 END), 0) AS cash_collected,
              COALESCE(SUM(CASE WHEN payment_method != 'Cash' THEN (total - COALESCE(returned_amount, 0)) ELSE 0 END), 0) AS online_collected,
              COALESCE(SUM(total - COALESCE(returned_amount, 0)), 0) AS total_sales
            FROM sales
            WHERE staff_user_id = ? AND status != 'Voided' AND substr(created_at, 1, 10) = ?`
          )
          .get(staff.id, prefix)
      : db
          .prepare(
            `SELECT
              COUNT(*) AS bills_count,
              COALESCE(SUM(CASE WHEN payment_method = 'Cash' THEN (total - COALESCE(returned_amount, 0)) ELSE 0 END), 0) AS cash_collected,
              COALESCE(SUM(CASE WHEN payment_method != 'Cash' THEN (total - COALESCE(returned_amount, 0)) ELSE 0 END), 0) AS online_collected,
              COALESCE(SUM(total - COALESCE(returned_amount, 0)), 0) AS total_sales
            FROM sales
            WHERE staff_user_id = ? AND status != 'Voided'`
          )
          .get(staff.id);

    const userShifts = shiftReport.filter((s) => s.userId === staff.id);
    const latestShift = userShifts[0] || null;
    const totalOpeningCash = roundCurrency(
      userShifts.reduce((sum, s) => sum + s.openingCash, 0)
    );
    const closedShifts = userShifts.filter((s) => s.closingCash !== null);
    const totalClosingCash =
      closedShifts.length > 0
        ? roundCurrency(closedShifts.reduce((sum, s) => sum + s.closingCash, 0))
        : null;
    const totalExpectedCash = roundCurrency(
      userShifts.reduce((sum, s) => sum + s.expectedCash, 0)
    );

    return {
      staffId: staff.id,
      staffName: staff.name,
      staffEmail: staff.email,
      role: staff.role,
      isActive: staff.is_active !== 0,
      billsCount: salesAgg?.bills_count || 0,
      cashCollected: roundCurrency(salesAgg?.cash_collected || 0),
      onlineCollected: roundCurrency(salesAgg?.online_collected || 0),
      totalSales: roundCurrency(salesAgg?.total_sales || 0),
      openingCash: totalOpeningCash,
      expectedCash: totalExpectedCash,
      closingCash: totalClosingCash,
      variance:
        totalClosingCash !== null
          ? roundCurrency(totalClosingCash - totalExpectedCash)
          : null,
      latestShiftStatus: latestShift?.status || 'none',
    };
  });

  return { staffSummary, shifts: shiftReport };
}

// Automated SQL Query Builder based on Customer Demand Filters
export function searchCustomersWithDemand({
  q = '',
  demandTier = 'all',
  category = 'all',
  minOrders = 0,
  sortBy = 'demand_spent',
} = {}) {
  const trimmedQ = String(q || '').trim().toLowerCase();
  const normalizedTier = String(demandTier || 'all').toLowerCase();
  const normalizedCategory = String(category || 'all').trim();
  const parsedMinOrders = Math.max(0, Number.parseInt(minOrders, 10) || 0);

  const whereClauses = ["u.role = 'customer'"];
  const params = [];
  const appliedRules = [];

  if (trimmedQ) {
    const pattern = `%${trimmedQ}%`;
    whereClauses.push(
      "(LOWER(u.name) LIKE ? OR LOWER(u.email) LIKE ? OR LOWER(COALESCE(u.phone, '')) LIKE ?)"
    );
    params.push(pattern, pattern, pattern);
    appliedRules.push(`Search: "${trimmedQ}"`);
  }

  if (normalizedCategory && normalizedCategory.toLowerCase() !== 'all') {
    whereClauses.push(`
      EXISTS (
        SELECT 1
        FROM sales s_cat
        JOIN sale_items si_cat ON si_cat.sale_id = s_cat.id
        LEFT JOIN products p_cat ON p_cat.id = si_cat.product_id
        WHERE s_cat.status = 'Completed'
          AND (s_cat.customer_id = u.id OR LOWER(s_cat.customer_email) = LOWER(u.email))
          AND LOWER(COALESCE(p_cat.category, '')) = LOWER(?)
      )
    `);
    params.push(normalizedCategory);
    appliedRules.push(`Category Demand: ${normalizedCategory}`);
  }

  const orderCountExpr = `
    COALESCE((
      SELECT COUNT(*)
      FROM sales s_cnt
      WHERE s_cnt.status = 'Completed'
        AND (s_cnt.customer_id = u.id OR LOWER(s_cnt.customer_email) = LOWER(u.email))
    ), 0)
  `;
  const totalSpentExpr = `
    COALESCE((
      SELECT SUM(s_sum.total)
      FROM sales s_sum
      WHERE s_sum.status = 'Completed'
        AND (s_sum.customer_id = u.id OR LOWER(s_sum.customer_email) = LOWER(u.email))
    ), 0)
  `;
  const totalUnitsExpr = `
    COALESCE((
      SELECT SUM(si_u.quantity)
      FROM sales s_u
      JOIN sale_items si_u ON si_u.sale_id = s_u.id
      WHERE s_u.status = 'Completed'
        AND (s_u.customer_id = u.id OR LOWER(s_u.customer_email) = LOWER(u.email))
    ), 0)
  `;
  const topCategoryExpr = `
    (
      SELECT p_top.category
      FROM sales s_top
      JOIN sale_items si_top ON si_top.sale_id = s_top.id
      JOIN products p_top ON p_top.id = si_top.product_id
      WHERE s_top.status = 'Completed'
        AND (s_top.customer_id = u.id OR LOWER(s_top.customer_email) = LOWER(u.email))
      GROUP BY p_top.category
      ORDER BY SUM(si_top.quantity) DESC, SUM(si_top.line_total) DESC
      LIMIT 1
    )
  `;
  const lastOrderAtExpr = `
    (
      SELECT MAX(s_last.created_at)
      FROM sales s_last
      WHERE s_last.status = 'Completed'
        AND (s_last.customer_id = u.id OR LOWER(s_last.customer_email) = LOWER(u.email))
    )
  `;

  const outerWhere = ['1 = 1'];
  const outerParams = [];

  if (parsedMinOrders > 0) {
    outerWhere.push('order_count >= ?');
    outerParams.push(parsedMinOrders);
    appliedRules.push(`Min Orders >= ${parsedMinOrders}`);
  }

  if (normalizedTier === 'high') {
    outerWhere.push('(total_spent >= 25 OR order_count >= 3)');
    appliedRules.push('Demand Tier: High Demand (Spend >= ₹25 or Orders >= 3)');
  } else if (normalizedTier === 'growing') {
    outerWhere.push('(order_count >= 1 AND total_spent < 25 AND order_count < 3)');
    appliedRules.push('Demand Tier: Growing Demand (1-2 orders, < ₹25)');
  } else if (normalizedTier === 'new') {
    outerWhere.push('order_count = 0');
    appliedRules.push('Demand Tier: New / Prospect (0 orders)');
  }

  const sortMap = {
    demand_spent: 'total_spent DESC, order_count DESC, name COLLATE NOCASE ASC',
    demand_orders: 'order_count DESC, total_spent DESC, name COLLATE NOCASE ASC',
    name_asc: 'name COLLATE NOCASE ASC',
    name_desc: 'name COLLATE NOCASE DESC',
    newest: 'created_at DESC',
  };
  const orderByClause = sortMap[sortBy] || sortMap.demand_spent;
  appliedRules.push(`Sort: ${sortBy}`);

  const sql = `
    SELECT * FROM (
      SELECT
        u.id,
        u.name,
        u.email,
        u.phone,
        u.created_at,
        ${orderCountExpr} AS order_count,
        ${totalSpentExpr} AS total_spent,
        ${totalUnitsExpr} AS total_units,
        ${topCategoryExpr} AS top_category,
        ${lastOrderAtExpr} AS last_order_at
      FROM users u
      WHERE ${whereClauses.join(' AND ')}
    ) AS customer_demand
    WHERE ${outerWhere.join(' AND ')}
    ORDER BY ${orderByClause}
  `;

  const rows = db.prepare(sql).all(...params, ...outerParams);

  const customers = rows.map((row) => {
    const orderCount = row.order_count || 0;
    const totalSpent = roundCurrency(row.total_spent || 0);
    let tier = 'New / Prospect';
    if (totalSpent >= 25 || orderCount >= 3) {
      tier = 'High Demand';
    } else if (orderCount >= 1) {
      tier = 'Growing Demand';
    }
    return {
      id: row.id,
      name: row.name,
      email: row.email,
      phone: row.phone || '',
      createdAt: row.created_at,
      orderCount,
      totalSpent,
      totalUnits: row.total_units || 0,
      topCategory: row.top_category || '',
      lastOrderAt: row.last_order_at || null,
      demandTier: tier,
    };
  });

  const availableCategories = db
    .prepare('SELECT DISTINCT category FROM products ORDER BY category COLLATE NOCASE ASC')
    .all()
    .map((r) => r.category);

  const summary = {
    totalMatched: customers.length,
    highDemandCount: customers.filter((c) => c.demandTier === 'High Demand').length,
    growingDemandCount: customers.filter((c) => c.demandTier === 'Growing Demand').length,
    newProspectCount: customers.filter((c) => c.demandTier === 'New / Prospect').length,
    totalRevenueMatched: roundCurrency(
      customers.reduce((sum, c) => sum + c.totalSpent, 0)
    ),
  };

  return {
    customers,
    summary,
    availableCategories,
    queryInfo: {
      appliedRules,
      engine: 'SQLite Dynamic Demand Query Builder',
    },
  };
}

export function createCustomerRecord({ name, email, phone = '' }) {
  const normalizedEmail = String(email).trim().toLowerCase();
  const id = `user-cust-${crypto.randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  const tempPassword = crypto.randomBytes(8).toString('hex');

  db.prepare(`
    INSERT INTO users (id, name, email, phone, password_hash, role, created_at)
    VALUES (?, ?, ?, ?, ?, 'customer', ?)
  `).run(
    id,
    String(name).trim(),
    normalizedEmail,
    String(phone || '').trim(),
    hashPassword(tempPassword),
    now
  );

  return {
    id,
    name: String(name).trim(),
    email: normalizedEmail,
    phone: String(phone || '').trim(),
    createdAt: now,
    orderCount: 0,
    totalSpent: 0,
    totalUnits: 0,
    topCategory: '',
    demandTier: 'New / Prospect',
  };
}

export function resetDemoData() {
  return runInTransaction(() => {
    const now = new Date().toISOString();
    db.exec('DELETE FROM held_bills; DELETE FROM shifts; DELETE FROM payment_transactions; DELETE FROM sale_items; DELETE FROM sales; DELETE FROM products;');

    db.prepare(`
      UPDATE settings
      SET store_name = ?, store_address = ?, store_phone = ?, default_tax_rate = ?, gst_number = ?, receipt_footer = ?, updated_at = ?
      WHERE id = 1
    `).run(
      DEFAULT_STORE_SETTINGS.storeName,
      DEFAULT_STORE_SETTINGS.storeAddress,
      DEFAULT_STORE_SETTINGS.storePhone,
      DEFAULT_STORE_SETTINGS.defaultTaxRate,
      DEFAULT_STORE_SETTINGS.gstNumber,
      DEFAULT_STORE_SETTINGS.receiptFooter,
      now
    );

    db.prepare(`
      UPDATE store_settings
      SET store_name = ?, store_address = ?, store_phone = ?, default_tax_rate = ?, updated_at = ?
      WHERE id = 1
    `).run(
      DEFAULT_STORE_SETTINGS.storeName,
      DEFAULT_STORE_SETTINGS.storeAddress,
      DEFAULT_STORE_SETTINGS.storePhone,
      DEFAULT_STORE_SETTINGS.defaultTaxRate,
      now
    );

    const insertProduct = db.prepare(`
      INSERT INTO products (id, name, sku, category, cost_price, price, stock, low_stock_threshold, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of INITIAL_PRODUCTS) {
      insertProduct.run(
        p.id,
        p.name,
        p.sku,
        p.category,
        p.costPrice,
        p.price,
        p.stock,
        p.lowStockThreshold ?? 5,
        now,
        now
      );
    }

    seedHistoricalSales();

    return {
      products: listProducts(true),
      sales: listSales({ includeCost: true }),
      settings: getStoreSettings(),
    };
  });
}
