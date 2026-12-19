import {
  formatDateTime,
  formatIndianPhone,
  getLocalDateKey,
} from '../data/initialData.js';

/**
 * Escapes a single cell value according to RFC 4180 CSV rules so commas,
 * quotes, and line breaks open cleanly in Microsoft Excel and Google Sheets.
 */
export function escapeCsvCell(value) {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/**
 * Formats an array of bill/sale objects into RFC 4180 CSV text.
 */
export function buildSalesCsv(sales = []) {
  const headers = [
    'Bill ID',
    'Date & Time',
    'Customer Name',
    'Customer Phone',
    'Items Summary',
    'Subtotal',
    'Tax / GST',
    'Total Amount',
    'Payment Mode',
    'Status',
  ];

  const rows = sales.map((sale) => {
    const itemsSummary = (sale.items || [])
      .map((item) => `${item.name} x${item.quantity}`)
      .join('; ');

    return [
      sale.invoiceNumber || sale.id || '',
      formatDateTime(sale.createdAt),
      sale.customerName || 'Walk-in Customer',
      formatIndianPhone(sale.customerPhone),
      itemsSummary,
      Number(sale.subtotal ?? 0).toFixed(2),
      Number(sale.taxAmount ?? 0).toFixed(2),
      Number(sale.total ?? 0).toFixed(2),
      sale.paymentMethod || '',
      sale.status || 'Completed',
    ];
  });

  return {
    rowCount: rows.length,
    csvContent: [headers, ...rows]
      .map((row) => row.map((cell) => escapeCsvCell(cell)).join(','))
      .join('\r\n'),
  };
}

/**
 * Generates CSV text and triggers a browser file download.
 */
export function exportSalesToCsv(sales = [], fileDate = getLocalDateKey()) {
  const { rowCount, csvContent } = buildSalesCsv(sales);

  const safeDate = /^\d{4}-\d{2}-\d{2}$/.test(String(fileDate || ''))
    ? fileDate
    : getLocalDateKey();
  const filename = `sales-report-${safeDate}.csv`;

  const blob = new Blob([`\uFEFF${csvContent}`], {
    type: 'text/csv;charset=utf-8;',
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);

  return { filename, count: rowCount };
}
