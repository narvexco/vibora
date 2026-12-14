import { authorizePaymentClient, getRazorpayConfig, isUuid, paymentJson, paymentRateLimit, validJsonBody } from './payment-common.js';

const providerRequest = async (path, method, body, config) => fetch(`https://api.razorpay.com/v1/${path}`, {
  method,
  headers: {
    Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`,
    ...(body ? { 'Content-Type': 'application/json' } : {}),
  },
  ...(body ? { body: JSON.stringify(body) } : {}),
  signal: AbortSignal.timeout(9000),
});

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return paymentJson(res, 405, { error: 'Method not allowed.' }); }
  if (!paymentRateLimit(req, 'order', 24)) { res.setHeader('Retry-After', '60'); return paymentJson(res, 429, { error: 'Too many checkout requests.' }); }
  if (!validJsonBody(req, res, 2048)) return;
  const allowedKeys = ['project_id', 'proposal_id', 'request_key'];
  if (Object.keys(req.body).some((key) => !allowedKeys.includes(key))
    || !isUuid(req.body.project_id) || !isUuid(req.body.proposal_id) || !isUuid(req.body.request_key)) {
    return paymentJson(res, 400, { error: 'Choose a valid project, proposal, and request key.' });
  }
  const config = getRazorpayConfig();
  if (!config) return paymentJson(res, 503, { error: 'Razorpay checkout is not configured. Set RAZORPAY_MODE (test or live) and matching Razorpay keys in Vercel.' });

  try {
    const authorized = await authorizePaymentClient(req);
    if (authorized.error) return paymentJson(res, authorized.error.status, { error: authorized.error.message });
    const { admin, user } = authorized.clients;
    const { project_id: projectId, proposal_id: proposalId, request_key: requestKey } = req.body;
    const [{ data: project, error: projectError }, { data: proposal, error: proposalError }] = await Promise.all([
      admin.from('projects').select('id, client_id, status, currency').eq('id', projectId).eq('client_id', user.id).maybeSingle(),
      admin.from('proposals').select('id, project_id, freelancer_id, proposed_amount, currency, status').eq('id', proposalId).eq('project_id', projectId).maybeSingle(),
    ]);
    if (projectError || proposalError) throw projectError || proposalError;
    if (!project || !proposal) return paymentJson(res, 404, { error: 'This project or selected proposal could not be found.' });
    if (project.status !== 'in_progress' || proposal.status !== 'accepted') return paymentJson(res, 409, { error: 'Checkout opens after both sides accept the project.' });
    if (project.currency !== 'INR' || proposal.currency !== 'INR') return paymentJson(res, 400, { error: 'The test checkout currently supports INR projects only.' });
    const amountPaise = Math.round(Number(proposal.proposed_amount) * 100);
    if (!Number.isSafeInteger(amountPaise) || amountPaise < 100 || amountPaise > 100_000_000) {
      return paymentJson(res, 400, { error: 'The proposal amount is outside the supported test checkout range.' });
    }

    const { data: existing, error: existingError } = await admin.from('payment_transactions')
      .select('id, provider_order_id, amount_paise, currency, status, mode')
      .eq('client_id', user.id).eq('request_key', requestKey).maybeSingle();
    if (existingError) throw existingError;
    if (existing) {
      if (existing.provider_order_id && ['created', 'captured'].includes(existing.status)) {
        return paymentJson(res, 200, { key_id: config.keyId, order_id: existing.provider_order_id, amount: Number(existing.amount_paise), currency: existing.currency, transaction_id: existing.id, mode: existing.mode || config.mode });
      }
      return paymentJson(res, 409, { error: 'This checkout attempt is already being processed. Start a fresh attempt if it does not appear shortly.' });
    }

    const { data: transaction, error: insertError } = await admin.from('payment_transactions').insert({
      client_id: user.id, freelancer_id: proposal.freelancer_id, project_id: projectId,
      proposal_id: proposalId, request_key: requestKey, amount_paise: amountPaise,
      currency: 'INR', mode: config.mode, status: 'creating',
    }).select('id').single();
    if (insertError?.code === '23505') {
      const { data: raced } = await admin.from('payment_transactions').select('id, provider_order_id, amount_paise, currency, status')
        .eq('client_id', user.id).eq('request_key', requestKey).maybeSingle();
      if (raced?.provider_order_id) return paymentJson(res, 200, { key_id: config.keyId, order_id: raced.provider_order_id, amount: Number(raced.amount_paise), currency: raced.currency, transaction_id: raced.id, mode: config.mode });
      return paymentJson(res, 409, { error: 'This checkout attempt is already being processed.' });
    }
    if (insertError) throw insertError;

    let response;
    try {
      response = await providerRequest('orders', 'POST', {
        amount: amountPaise,
        currency: 'INR',
        receipt: `vib_${transaction.id}`,
        notes: { vibora_transaction: transaction.id, vibora_project: projectId },
      }, config);
    } catch {
      await admin.from('payment_transactions').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', transaction.id);
      return paymentJson(res, 502, { error: 'Razorpay test checkout could not be reached. Retry with a new checkout attempt.' });
    }
    const providerOrder = await response.json().catch(() => ({}));
    if (!response.ok || typeof providerOrder.id !== 'string') {
      await admin.from('payment_transactions').update({ status: 'failed', updated_at: new Date().toISOString() }).eq('id', transaction.id);
      console.warn(JSON.stringify({ event: 'payments.test_order_failed', providerStatus: response.status }));
      return paymentJson(res, 502, { error: 'Razorpay could not create a test order. Check the test credentials and try again.' });
    }
    const { error: saveError } = await admin.from('payment_transactions').update({
      provider_order_id: providerOrder.id, status: 'created', updated_at: new Date().toISOString(),
    }).eq('id', transaction.id);
    if (saveError) {
      console.error(JSON.stringify({ event: 'payments.test_order_persist_failed', transactionId: transaction.id }));
      return paymentJson(res, 503, { error: 'Test order was created but could not be linked to its ledger record. Do not retry; contact the Vibora admin.' });
    }
    console.info(JSON.stringify({ event: 'payments.order_created', transactionId: transaction.id, mode: config.mode }));
    return paymentJson(res, 200, { key_id: config.keyId, order_id: providerOrder.id, amount: amountPaise, currency: 'INR', transaction_id: transaction.id, mode: config.mode });
  } catch (error) {
    console.error(JSON.stringify({ event: 'payments.test_order_error', code: /^[A-Z0-9_-]{1,32}$/i.test(String(error?.code || '')) ? error.code : 'unknown' }));
    return paymentJson(res, 503, { error: 'The payment ledger is unavailable. Apply supabase/payments.sql and try again.' });
  }
}
