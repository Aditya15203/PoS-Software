import {
  formatCurrency,
  formatDateTime,
  formatIndianPhone,
} from '../data/initialData';

export default function ReceiptModal({ sale, storeSettings, onClose }) {
  if (!sale) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs print:static print:bg-white print:p-0">
      <div className="max-h-[92vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white shadow-2xl print:max-h-none print:max-w-full print:rounded-none print:shadow-none">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4 print:hidden">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Generated Bill / Receipt</h2>
            <p className="text-xs text-slate-500">Invoice {sale.invoiceNumber}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2.5 py-1.5 text-sm font-medium text-slate-500 hover:bg-slate-100 hover:text-slate-700"
          >
            Close
          </button>
        </div>

        <div id="printable-receipt" className="px-6 py-6 font-mono text-xs text-slate-800">
          <div className="border-b border-dashed border-slate-300 pb-4 text-center">
            <h3 className="text-base font-bold tracking-wide text-slate-900 uppercase">
              {storeSettings.storeName}
            </h3>
            {storeSettings.storeAddress && (
              <p className="mt-1 text-slate-600">{storeSettings.storeAddress}</p>
            )}
            {storeSettings.storePhone && (
              <p className="text-slate-600">Tel: {formatIndianPhone(storeSettings.storePhone)}</p>
            )}
            {storeSettings.gstNumber && (
              <p className="mt-0.5 font-semibold text-slate-700">
                GSTIN: {storeSettings.gstNumber}
              </p>
            )}
          </div>

          <div className="space-y-1 border-b border-dashed border-slate-300 py-3">
            <div className="flex justify-between">
              <span className="text-slate-500">Invoice #:</span>
              <span className="font-semibold text-slate-900">{sale.invoiceNumber}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Date:</span>
              <span>{formatDateTime(sale.createdAt)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Customer:</span>
              <span>{sale.customerName}</span>
            </div>
            {sale.customerPhone && (
              <div className="flex justify-between">
                <span className="text-slate-500">Phone:</span>
                <span>{formatIndianPhone(sale.customerPhone)}</span>
              </div>
            )}
            {sale.staffName && (
              <div className="flex justify-between">
                <span className="text-slate-500">Cashier / Staff:</span>
                <span>{sale.staffName}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-500">Payment:</span>
              <span className="font-semibold">
                {sale.paymentMethod} ({sale.paymentStatus || 'Successful'})
              </span>
            </div>
            {sale.transactionId && (
              <div className="flex justify-between">
                <span className="text-slate-500">Transaction ID:</span>
                <span className="font-semibold text-slate-900">{sale.transactionId}</span>
              </div>
            )}
            {sale.paymentReference && (
              <div className="flex justify-between">
                <span className="text-slate-500">Payment Ref:</span>
                <span>{sale.paymentReference}</span>
              </div>
            )}
            {sale.status === 'Voided' && (
              <div className="mt-2 rounded bg-rose-50 py-1 text-center font-bold text-rose-700">
                *** VOIDED / REFUNDED ***
              </div>
            )}
          </div>

          <div className="border-b border-dashed border-slate-300 py-3">
            <div className="mb-2 grid grid-cols-12 font-semibold text-slate-600">
              <span className="col-span-6">Item</span>
              <span className="col-span-2 text-right">Qty</span>
              <span className="col-span-4 text-right">Amount</span>
            </div>
            <div className="space-y-2">
              {sale.items.map((item) => (
                <div key={item.productId} className="grid grid-cols-12 items-start">
                  <div className="col-span-6 pr-2">
                    <p className="font-medium text-slate-900">{item.name}</p>
                    <p className="text-[11px] text-slate-500">
                      @ {formatCurrency(item.unitPrice)}
                    </p>
                  </div>
                  <span className="col-span-2 text-right">{item.quantity}</span>
                  <span className="col-span-4 text-right font-medium text-slate-900">
                    {formatCurrency(item.lineTotal)}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className="space-y-1.5 border-b border-dashed border-slate-300 py-3">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span>{formatCurrency(sale.subtotal)}</span>
            </div>
            {sale.discountAmount > 0 && (
              <div className="flex justify-between text-emerald-700">
                <span>Discount</span>
                <span>-{formatCurrency(sale.discountAmount)}</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-slate-600">Tax ({sale.taxRate}%)</span>
              <span>{formatCurrency(sale.taxAmount)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-sm font-bold text-slate-900">
              <span>GRAND TOTAL</span>
              <span>{formatCurrency(sale.total)}</span>
            </div>

            {sale.paymentMethod === 'Cash' && (
              <>
                <div className="flex justify-between pt-1 text-slate-600">
                  <span>Cash Tendered</span>
                  <span>{formatCurrency(sale.cashReceived)}</span>
                </div>
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>Change Due</span>
                  <span>{formatCurrency(sale.changeDue)}</span>
                </div>
              </>
            )}
          </div>

          <div className="pt-4 text-center text-[11px] text-slate-500">
            <p className="font-semibold text-slate-700">
              {storeSettings.receiptFooter || 'Thank you for shopping with us!'}
            </p>
            <p className="mt-0.5">Please keep this receipt for your records.</p>
          </div>
        </div>

        <div className="flex gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4 print:hidden">
          <button
            type="button"
            onClick={() => window.print()}
            className="flex-1 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-slate-800"
          >
            Print Bill
          </button>
          <button
            type="button"
            onClick={onClose}
            className="flex-1 rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 transition hover:bg-slate-100"
          >
            New Sale
          </button>
        </div>
      </div>
    </div>
  );
}
