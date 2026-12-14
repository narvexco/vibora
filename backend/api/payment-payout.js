import { authorizePaymentClient, getRazorpayConfig, isUuid, paymentJson, paymentRateLimit, validJsonBody } from './payment-common.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return paymentJson(res, 405, { error: 'Method not allowed.' });
  }
  if (!paymentRateLimit(req, 'payout', 20)) {
    res.setHeader('Retry-After', '60');
    return paymentJson(res, 429, { error: 'Too many payout requests. Wait a minute and try again.' });
  }
  if (!validJsonBody(req, res, 1024)) return;

  const projectId = typeof req.body?.project_id === 'string' ? req.body.project_id.trim() : '';
  if (!isUuid(projectId)) {
    return paymentJson(res, 400, { error: 'Choose a valid project to release payout.' });
  }

  const config = getRazorpayConfig();
  if (!config) {
    return paymentJson(res, 503, { error: 'Payment service is not configured. Check RAZORPAY_MODE and Razorpay keys in Vercel.' });
  }

  try {
    const authorized = await authorizePaymentClient(req);
    if (authorized.error) return paymentJson(res, authorized.error.status, { error: authorized.error.message });
    const { admin, user } = authorized.clients;

    const { data: tx, error: txErr } = await admin
      .from('payment_transactions')
      .select('id, client_id, freelancer_id, project_id, amount_paise, currency, status, mode, payout_status')
      .eq('project_id', projectId)
      .eq('client_id', user.id)
      .eq('status', 'captured')
      .order('captured_at', { ascending: false })
      .limit(1)
      .maybeSingle();

    if (txErr) {
      if (['42703', 'PGRST204'].includes(txErr.code)) {
        return paymentJson(res, 503, { error: 'Apply supabase/payments-live.sql in Supabase SQL Editor to enable payout release.' });
      }
      throw txErr;
    }
    if (!tx) {
      return paymentJson(res, 404, { error: 'No captured payment found for this project yet.' });
    }
    if (tx.payout_status === 'processed' || tx.payout_status === 'queued') {
      return paymentJson(res, 200, { released: true, payout_status: tx.payout_status, mode: tx.mode });
    }

    const { data: payoutAccount } = await admin
      .from('vibora_payment_preferences')
      .select('upi_vpa, bank_ifsc, bank_account_last4, bank_name, razorpay_fund_account_id')
      .eq('user_id', tx.freelancer_id)
      .maybeSingle();

    const upiVpa = String(payoutAccount?.upi_vpa || '').trim();
    const fundAccountId = String(payoutAccount?.razorpay_fund_account_id || '').trim();
    const hasBank = Boolean(payoutAccount?.bank_ifsc && payoutAccount?.bank_account_last4);
    if (!upiVpa && !hasBank) {
      return paymentJson(res, 409, { error: 'The freelancer has not saved a UPI ID or linked bank account in My Studio yet.' });
    }

    let payoutStatus = 'queued';
    let payoutReference = `vib_payout_${tx.id.slice(0, 8)}`;

    // If RazorpayX Payouts account is configured, dispatch an automated payout to linked bank or UPI.
    const razorpayxAccount = String(process.env.RAZORPAYX_ACCOUNT_NUMBER || '').trim();
    if (razorpayxAccount) {
      const payoutBody = fundAccountId
        ? {
            account_number: razorpayxAccount,
            fund_account_id: fundAccountId,
            amount: Number(tx.amount_paise),
            currency: 'INR',
            mode: 'IMPS',
            purpose: 'payout',
            queue_if_low_balance: true,
            reference_id: tx.id,
          }
        : {
            account_number: razorpayxAccount,
            amount: Number(tx.amount_paise),
            currency: 'INR',
            mode: 'UPI',
            purpose: 'payout',
            fund_account: {
              account_type: 'vpa',
              vpa: { address: upiVpa },
              contact: { name: 'Vibora Freelancer', type: 'vendor' },
            },
            queue_if_low_balance: true,
            reference_id: tx.id,
          };
      const payoutResp = await fetch('https://api.razorpay.com/v1/payouts', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payoutBody),
        signal: AbortSignal.timeout(9000),
      });
      const payoutJson = await payoutResp.json().catch(() => ({}));
      if (payoutResp.ok && payoutJson.id) {
        payoutStatus = payoutJson.status === 'processed' ? 'processed' : 'queued';
        payoutReference = payoutJson.id;
      }
    }

    const destinationLabel = upiVpa || `${payoutAccount.bank_name || 'Bank'} ••••${payoutAccount.bank_account_last4}`;
    const { error: updateErr } = await admin
      .from('payment_transactions')
      .update({
        payout_status: payoutStatus,
        payout_upi_vpa: destinationLabel,
        payout_reference: payoutReference,
        payout_released_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq('id', tx.id);
    if (updateErr) throw updateErr;

    console.info(JSON.stringify({ event: 'payments.payout_released', transactionId: tx.id, payoutStatus, mode: tx.mode }));
    return paymentJson(res, 200, {
      released: true,
      payout_status: payoutStatus,
      payout_upi_vpa: destinationLabel,
      payout_reference: payoutReference,
      mode: tx.mode,
    });
  } catch (error) {
    console.error(JSON.stringify({ event: 'payments.payout_error', code: error?.code || 'unknown' }));
    return paymentJson(res, 503, { error: 'Payout could not be released right now. Try again shortly.' });
  }
}
