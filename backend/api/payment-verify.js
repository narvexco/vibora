import { authorizePaymentClient, getRazorpayConfig, isUuid, paymentJson, paymentRateLimit, validJsonBody } from './payment-common.js';
import { verifyRazorpayCheckoutSignature } from './payment-security.js';

const validProviderId = (value, max = 80) => typeof value === 'string' && value.length > 0 && value.length <= max && /^[A-Za-z0-9_-]+$/.test(value);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return paymentJson(res, 405, { error: 'Method not allowed.' }); }
  if (!paymentRateLimit(req, 'verify', 24)) { res.setHeader('Retry-After', '60'); return paymentJson(res, 429, { error: 'Too many payment verification attempts.' }); }
  if (!validJsonBody(req, res, 2048)) return;
  const allowed = ['transaction_id', 'razorpay_order_id', 'razorpay_payment_id', 'razorpay_signature'];
  if (Object.keys(req.body).some((key) => !allowed.includes(key))
    || !isUuid(req.body.transaction_id)
    || !validProviderId(req.body.razorpay_order_id)
    || !validProviderId(req.body.razorpay_payment_id)
    || typeof req.body.razorpay_signature !== 'string' || !/^[a-f0-9]{64}$/i.test(req.body.razorpay_signature)) {
    return paymentJson(res, 400, { error: 'The checkout confirmation is incomplete.' });
  }
  const config = getRazorpayConfig();
  if (!config) return paymentJson(res, 503, { error: 'Payment verification is not configured. Check RAZORPAY_MODE and Razorpay keys in Vercel.' });
  if (!verifyRazorpayCheckoutSignature(req.body.razorpay_order_id, req.body.razorpay_payment_id, req.body.razorpay_signature, config.keySecret)) {
    return paymentJson(res, 400, { error: 'Payment confirmation could not be verified.' });
  }

  try {
    const authorized = await authorizePaymentClient(req);
    if (authorized.error) return paymentJson(res, authorized.error.status, { error: authorized.error.message });
    const { admin, user } = authorized.clients;
    const { data: transaction, error: transactionError } = await admin.from('payment_transactions')
      .select('id, client_id, provider_order_id, provider_payment_id, amount_paise, currency, status')
      .eq('id', req.body.transaction_id).eq('client_id', user.id)
      .eq('provider_order_id', req.body.razorpay_order_id).maybeSingle();
    if (transactionError) throw transactionError;
    if (!transaction) return paymentJson(res, 404, { error: 'Payment order was not found for your account.' });
    if (transaction.status === 'captured' && transaction.provider_payment_id === req.body.razorpay_payment_id) {
      return paymentJson(res, 200, { verified: true, status: 'captured', mode: config.mode });
    }
    if (!['created', 'failed'].includes(transaction.status)) return paymentJson(res, 409, { error: 'This payment order cannot be verified in its current state.' });

    const providerResponse = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(req.body.razorpay_payment_id)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}` },
      signal: AbortSignal.timeout(9000),
    });
    if (!providerResponse.ok) return paymentJson(res, 502, { error: 'Razorpay payment status could not be checked. Try again shortly.' });
    const payment = await providerResponse.json().catch(() => ({}));
    if (payment.order_id !== transaction.provider_order_id
      || Number(payment.amount) !== Number(transaction.amount_paise)
      || payment.currency !== transaction.currency) {
      console.warn(JSON.stringify({ event: 'payments.test_verification_mismatch', transactionId: transaction.id }));
      return paymentJson(res, 400, { error: 'The payment details do not match this project.' });
    }
    if (payment.status !== 'captured') return paymentJson(res, 409, { error: 'Razorpay has not captured this test payment yet. Refresh in a moment.' });

    const { data: saved, error: updateError } = await admin.from('payment_transactions').update({
      status: 'captured', provider_payment_id: payment.id,
      captured_at: new Date().toISOString(), updated_at: new Date().toISOString(),
    }).eq('id', transaction.id).in('status', ['created', 'failed']).select('id').maybeSingle();
    if (updateError) throw updateError;
    if (!saved) {
      const { data: current } = await admin.from('payment_transactions').select('status, provider_payment_id').eq('id', transaction.id).maybeSingle();
      if (current?.status !== 'captured' || current.provider_payment_id !== payment.id) return paymentJson(res, 409, { error: 'Payment state changed while checking. Refresh the project.' });
    }
    console.info(JSON.stringify({ event: 'payments.payment_verified', transactionId: transaction.id, mode: config.mode }));
    return paymentJson(res, 200, { verified: true, status: 'captured', mode: config.mode });
  } catch (error) {
    console.error(JSON.stringify({ event: 'payments.test_verify_error', code: /^[A-Z0-9_-]{1,32}$/i.test(String(error?.code || '')) ? error.code : 'unknown' }));
    return paymentJson(res, 503, { error: 'Payment status could not be recorded. Check the payments SQL migration and retry.' });
  }
}
