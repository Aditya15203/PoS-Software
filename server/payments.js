import crypto from 'node:crypto';
import QRCode from 'qrcode';
import Razorpay from 'razorpay';
import { getActiveRazorpayCredentials } from './db.js';

function getRazorpayConfig() {
  const { keyId, keySecret, source } = getActiveRazorpayCredentials();
  const webhookSecret = process.env.RAZORPAY_WEBHOOK_SECRET?.trim() || '';
  const currency = (process.env.UPI_CURRENCY || process.env.CARD_CURRENCY || 'INR')
    .trim()
    .toUpperCase();
  return {
    configured: Boolean(keyId && keySecret),
    webhookConfigured: Boolean(webhookSecret),
    keyId,
    keySecret,
    source,
    webhookSecret,
    currency,
  };
}

function createRazorpayClient() {
  const cfg = getRazorpayConfig();
  if (!cfg.configured) {
    const err = new Error(
      'Razorpay Payment Gateway is not configured. Add Razorpay Key ID & Key Secret in Store & Security Settings or .env.'
    );
    err.status = 503;
    throw err;
  }
  return {
    client: new Razorpay({ key_id: cfg.keyId, key_secret: cfg.keySecret }),
    cfg,
  };
}

export function getPaymentCapabilities() {
  const rzp = getRazorpayConfig();
  return {
    cash: {
      enabled: true,
      provider: 'internal_cash',
      label: 'Cash Register',
    },
    upi: {
      enabled: rzp.configured,
      webhookEnabled: rzp.webhookConfigured,
      provider: 'razorpay',
      source: rzp.source,
      currency: rzp.currency,
      label: 'Razorpay UPI (QR & VPA)',
      missingEnv: rzp.configured ? [] : ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
    },
    card: {
      enabled: rzp.configured,
      webhookEnabled: rzp.webhookConfigured,
      provider: 'razorpay',
      source: rzp.source,
      keyId: rzp.keyId,
      currency: rzp.currency,
      label: 'Razorpay Secure Card Checkout',
      missingEnv: rzp.configured ? [] : ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
    },
  };
}

export function isValidUpiVpa(vpa) {
  return /^[a-zA-Z0-9._-]{2,64}@[a-zA-Z]{2,32}$/.test(String(vpa || '').trim());
}

async function razorpayRequest(path, { method = 'GET', body } = {}) {
  const cfg = getRazorpayConfig();
  if (!cfg.configured) {
    const err = new Error(
      'Razorpay Payment Gateway is not configured on the server. Set RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET in .env.'
    );
    err.status = 503;
    throw err;
  }

  const auth = Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString('base64');
  const response = await fetch(`https://api.razorpay.com/v1${path}`, {
    method,
    headers: {
      Authorization: `Basic ${auth}`,
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message =
      data?.error?.description ||
      data?.error?.reason ||
      `Razorpay API error (${response.status})`;
    const err = new Error(message);
    err.status = response.status >= 500 ? 502 : 400;
    throw err;
  }
  return data;
}

export async function initiateRazorpayUpi({
  amount,
  orderReference,
  transactionId,
  customerName,
  upiMode = 'qr',
  upiId = '',
}) {
  const { client, cfg } = createRazorpayClient();
  const amountMinor = Math.round(Number(amount) * 100);

  const rzpOrder = await client.orders.create({
    amount: amountMinor,
    currency: cfg.currency,
    receipt: orderReference,
    notes: {
      transaction_id: transactionId,
      order_reference: orderReference,
      upi_mode: upiMode,
      upi_id: upiId || '',
    },
  });

  try {
    const qrPayload = await razorpayRequest('/payments/qr_codes', {
      method: 'POST',
      body: {
        type: 'upi_qr',
        name: `${customerName} - ${orderReference}`.slice(0, 50),
        usage: 'single_use',
        fixed_amount: true,
        payment_amount: amountMinor,
        description: `Order ${orderReference} (${transactionId})`.slice(0, 255),
        notes: {
          transaction_id: transactionId,
          order_reference: orderReference,
          razorpay_order_id: rzpOrder.id,
          upi_id: upiId || '',
        },
      },
    });

    let qrCodeUrl = qrPayload.image_url || '';
    if (qrPayload.image_content) {
      qrCodeUrl = await QRCode.toDataURL(qrPayload.image_content, { width: 280, margin: 2 });
    }

    return {
      provider: 'razorpay',
      currency: cfg.currency,
      providerOrderId: rzpOrder.id,
      providerQrId: qrPayload.id,
      paymentReference: qrPayload.id,
      qrCodeUrl,
      paymentUrl: '',
      gatewayResponse: { order: rzpOrder, qrCode: qrPayload },
    };
  } catch (qrErr) {
    if (qrErr.status !== 400) {
      throw qrErr;
    }

    const linkPayload = await razorpayRequest('/payment_links', {
      method: 'POST',
      body: {
        amount: amountMinor,
        currency: cfg.currency,
        description: `Order ${orderReference} (${transactionId})`.slice(0, 255),
        customer: {
          name: customerName || 'Customer',
        },
        notes: {
          transaction_id: transactionId,
          order_reference: orderReference,
          razorpay_order_id: rzpOrder.id,
          upi_mode: upiMode,
          upi_id: upiId || '',
        },
      },
    });

    const qrCodeUrl = linkPayload.short_url
      ? await QRCode.toDataURL(linkPayload.short_url, { width: 280, margin: 2 })
      : '';

    return {
      provider: 'razorpay',
      currency: cfg.currency,
      providerOrderId: rzpOrder.id,
      providerQrId: linkPayload.id,
      paymentReference: linkPayload.id,
      qrCodeUrl,
      paymentUrl: linkPayload.short_url || '',
      gatewayResponse: { order: rzpOrder, paymentLink: linkPayload },
    };
  }
}

export async function createRazorpayCardOrder({
  amount,
  orderReference,
  transactionId,
}) {
  const { client, cfg } = createRazorpayClient();
  const amountMinor = Math.round(Number(amount) * 100);

  const rzpOrder = await client.orders.create({
    amount: amountMinor,
    currency: cfg.currency,
    receipt: orderReference,
    notes: {
      transaction_id: transactionId,
      order_reference: orderReference,
      payment_method: 'card',
    },
  });

  return {
    provider: 'razorpay',
    keyId: cfg.keyId,
    orderId: rzpOrder.id,
    amount: rzpOrder.amount,
    currency: rzpOrder.currency,
    paymentReference: rzpOrder.id,
    gatewayResponse: { order: rzpOrder },
  };
}

export async function verifyRazorpayCardPayment({
  txnRow,
  razorpayOrderId,
  razorpayPaymentId,
  razorpaySignature,
}) {
  const { client, cfg } = createRazorpayClient();

  if (txnRow.provider_order_id && razorpayOrderId !== txnRow.provider_order_id) {
    const err = new Error('Order ID mismatch during payment signature verification.');
    err.status = 400;
    throw err;
  }

  const expectedSignature = crypto
    .createHmac('sha256', cfg.keySecret)
    .update(`${razorpayOrderId}|${razorpayPaymentId}`)
    .digest('hex');

  const receivedSignature = String(razorpaySignature || '').trim();
  const validSignature =
    expectedSignature.length === receivedSignature.length &&
    crypto.timingSafeEqual(
      Buffer.from(expectedSignature, 'utf8'),
      Buffer.from(receivedSignature, 'utf8')
    );

  if (!validSignature) {
    const err = new Error('Invalid Razorpay payment signature. Transaction rejected.');
    err.status = 400;
    throw err;
  }

  const payment = await client.payments.fetch(razorpayPaymentId);
  if (payment.order_id && payment.order_id !== razorpayOrderId) {
    const err = new Error('Payment does not match Razorpay order.');
    err.status = 400;
    throw err;
  }

  return {
    providerPaymentId: payment.id || razorpayPaymentId,
    paymentReference: payment.acquirer_data?.auth_code || payment.id || razorpayPaymentId,
    cardBrand: payment.card?.network || payment.method || 'Card',
    cardLast4: payment.card?.last4 || '',
    gatewayResponse: {
      id: payment.id,
      order_id: payment.order_id,
      status: payment.status,
      method: payment.method,
      card_network: payment.card?.network || '',
      card_last4: payment.card?.last4 || '',
    },
  };
}

export async function fetchRazorpayTransactionStatus(txnRow) {
  if (txnRow.provider_qr_id && txnRow.provider_qr_id.startsWith('plink_')) {
    const linkData = await razorpayRequest(`/payment_links/${txnRow.provider_qr_id}`);
    if (linkData.status === 'paid') {
      const paymentList = Array.isArray(linkData.payments) ? linkData.payments : [];
      const paidPayment = paymentList[0] || {};
      return {
        status: 'Successful',
        providerPaymentId: paidPayment.payment_id || linkData.id,
        paymentReference: paidPayment.payment_id || linkData.id,
        gatewayResponse: { paymentLink: linkData },
      };
    }
    if (linkData.status === 'cancelled' || linkData.status === 'expired') {
      return {
        status: 'Cancelled',
        failureReason: `Razorpay payment link ${linkData.status}.`,
        gatewayResponse: { paymentLink: linkData },
      };
    }
    return { status: 'Pending', gatewayResponse: { paymentLink: linkData } };
  }

  if (txnRow.provider_qr_id) {
    const qrData = await razorpayRequest(`/payments/qr_codes/${txnRow.provider_qr_id}`);
    const paymentsList = await razorpayRequest(
      `/payments/qr_codes/${txnRow.provider_qr_id}/payments`
    );
    const items = Array.isArray(paymentsList?.items) ? paymentsList.items : [];
    const captured = items.find((p) => p.status === 'captured');
    if (captured) {
      return {
        status: 'Successful',
        providerPaymentId: captured.id,
        paymentReference: captured.acquirer_data?.rrn || captured.id,
        gatewayResponse: { qr: qrData, payment: captured },
      };
    }

    const failed = items.find((p) => p.status === 'failed');
    if (failed) {
      return {
        status: 'Failed',
        failureReason: failed.error_description || 'UPI payment failed at gateway.',
        gatewayResponse: { qr: qrData, payment: failed },
      };
    }

    if (qrData.status === 'closed' && qrData.close_reason === 'paid') {
      return {
        status: 'Successful',
        providerPaymentId: txnRow.provider_payment_id || qrData.id,
        paymentReference: qrData.id,
        gatewayResponse: { qr: qrData },
      };
    }
    if (qrData.status === 'closed') {
      return {
        status: 'Cancelled',
        failureReason: 'UPI QR code closed or expired.',
        gatewayResponse: { qr: qrData },
      };
    }

    return { status: 'Pending', gatewayResponse: { qr: qrData } };
  }

  if (txnRow.provider_order_id) {
    const orderPayments = await razorpayRequest(`/orders/${txnRow.provider_order_id}/payments`);
    const items = Array.isArray(orderPayments?.items) ? orderPayments.items : [];
    const captured = items.find((p) => p.status === 'captured' || p.status === 'authorized');
    if (captured) {
      return {
        status: 'Successful',
        providerPaymentId: captured.id,
        paymentReference:
          captured.acquirer_data?.auth_code ||
          captured.acquirer_data?.rrn ||
          captured.id,
        cardBrand: captured.card?.network || '',
        cardLast4: captured.card?.last4 || '',
        gatewayResponse: {
          id: captured.id,
          status: captured.status,
          method: captured.method,
        },
      };
    }
    const failed = items.find((p) => p.status === 'failed');
    if (failed) {
      return {
        status: txnRow.method === 'Card' ? 'Declined' : 'Failed',
        failureReason: failed.error_description || 'Payment failed at gateway.',
        gatewayResponse: { id: failed.id, status: failed.status },
      };
    }
  }

  return { status: 'Pending', gatewayResponse: {} };
}

export async function cancelRazorpayTransaction(txnRow) {
  if (!txnRow.provider_qr_id) return { cancelled: true };
  if (txnRow.provider_qr_id.startsWith('plink_')) {
    return razorpayRequest(`/payment_links/${txnRow.provider_qr_id}/cancel`, {
      method: 'POST',
    });
  }
  return razorpayRequest(`/payments/qr_codes/${txnRow.provider_qr_id}/close`, {
    method: 'POST',
  });
}

export function verifyRazorpayWebhookSignature(rawBodyBuffer, signatureHeader) {
  const cfg = getRazorpayConfig();
  if (!cfg.webhookSecret || !signatureHeader) return false;
  const expected = crypto
    .createHmac('sha256', cfg.webhookSecret)
    .update(rawBodyBuffer)
    .digest('hex');
  const received = String(signatureHeader).trim();
  if (expected.length !== received.length) return false;
  return crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(received));
}
