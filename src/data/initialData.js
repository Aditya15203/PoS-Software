export const DEFAULT_STORE_SETTINGS = {
  storeName: "Aditya's POS",
  storeAddress: '240 Market Street, Suite 4B',
  storePhone: '+91 98765 43210',
  defaultTaxRate: 5,
  gstNumber: '27AABCU9603R1ZM',
  receiptFooter: 'Thank you for shopping with us! Please visit again.',
};

export const PRODUCT_CATEGORIES = [
  'Beverages',
  'Snacks',
  'Dairy & Bakery',
  'Groceries',
  'Personal Care',
  'Household',
];

export const INITIAL_PRODUCTS = [
  {
    id: 'prod-1',
    name: 'Arabica Cold Brew Coffee',
    sku: 'BEV-1001',
    category: 'Beverages',
    costPrice: 2.1,
    price: 4.5,
    stock: 28,
    lowStockThreshold: 6,
  },
  {
    id: 'prod-2',
    name: 'Sparkling Mineral Water 500ml',
    sku: 'BEV-1002',
    category: 'Beverages',
    costPrice: 0.75,
    price: 1.99,
    stock: 45,
    lowStockThreshold: 10,
  },
  {
    id: 'prod-3',
    name: 'Artisan Sourdough Loaf',
    sku: 'BAK-2001',
    category: 'Dairy & Bakery',
    costPrice: 2.5,
    price: 5.5,
    stock: 12,
    lowStockThreshold: 5,
  },
  {
    id: 'prod-4',
    name: 'Organic Whole Milk 1L',
    sku: 'DAI-2002',
    category: 'Dairy & Bakery',
    costPrice: 1.8,
    price: 3.49,
    stock: 4,
    lowStockThreshold: 6,
  },
  {
    id: 'prod-5',
    name: 'Sea Salt Kettle Chips',
    sku: 'SNK-3001',
    category: 'Snacks',
    costPrice: 1.4,
    price: 3.25,
    stock: 32,
    lowStockThreshold: 8,
  },
  {
    id: 'prod-6',
    name: 'Roasted Almonds 200g',
    sku: 'SNK-3002',
    category: 'Snacks',
    costPrice: 3.6,
    price: 6.99,
    stock: 18,
    lowStockThreshold: 5,
  },
  {
    id: 'prod-7',
    name: 'Extra Virgin Olive Oil 500ml',
    sku: 'GRO-4001',
    category: 'Groceries',
    costPrice: 6.5,
    price: 12.5,
    stock: 15,
    lowStockThreshold: 4,
  },
  {
    id: 'prod-8',
    name: 'Basmati Rice 2kg',
    sku: 'GRO-4002',
    category: 'Groceries',
    costPrice: 3.8,
    price: 7.25,
    stock: 22,
    lowStockThreshold: 5,
  },
  {
    id: 'prod-9',
    name: 'Herbal Hand Wash 250ml',
    sku: 'PER-5001',
    category: 'Personal Care',
    costPrice: 1.9,
    price: 4.75,
    stock: 3,
    lowStockThreshold: 5,
  },
  {
    id: 'prod-10',
    name: 'Eco Dishwashing Liquid 500ml',
    sku: 'HOU-6001',
    category: 'Household',
    costPrice: 1.6,
    price: 3.99,
    stock: 0,
    lowStockThreshold: 5,
  },
];

export function hasPermission(user, permission) {
  if (!user) return false;
  if (Array.isArray(user.permissions) && user.permissions.length > 0) {
    return user.permissions.includes(permission);
  }
  return false;
}

export function roundCurrency(value) {
  return Math.round(((Number(value) || 0) + Number.EPSILON) * 100) / 100;
}

export function formatCurrency(amount) {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number(amount) || 0);
}

/**
 * Validates an Indian mobile number (10 digits starting with 6-9, optional +91/91/0 prefix).
 * Empty strings pass because phone numbers are optional in POS forms unless required.
 */
export function isValidIndianPhone(input) {
  const raw = String(input || '').trim();
  if (!raw) return true;
  const compact = raw.replace(/[\s()-]/g, '');
  return /^(?:\+91|91|0)?[6-9]\d{9}$/.test(compact);
}

/**
 * Normalizes a valid 10-digit Indian mobile number into '+91 XXXXX XXXXX' display format.
 */
export function formatIndianPhone(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const compact = raw.replace(/[\s()-]/g, '');
  const match = /^(?:\+91|91|0)?([6-9]\d{9})$/.exec(compact);
  if (!match) return raw;
  const digits = match[1];
  return `+91 ${digits.slice(0, 5)} ${digits.slice(5)}`;
}

export function getLocalDateKey(dateInput = new Date()) {
  const d = typeof dateInput === 'string' ? new Date(dateInput) : dateInput;
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDateTime(isoString) {
  const date = new Date(isoString);
  return date.toLocaleString('en-IN', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function generateInvoiceNumber(existingSales) {
  const todayCompact = getLocalDateKey().replace(/-/g, '');
  const todayPrefix = `INV-${todayCompact}-`;
  const countToday = existingSales.filter((s) => s.invoiceNumber.startsWith(todayPrefix)).length;
  return `${todayPrefix}${String(countToday + 1).padStart(4, '0')}`;
}
