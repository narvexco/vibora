import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { getRazorpayConfig, getRazorpayTestConfig } from '../backend/api/payment-common.js';
import { isRazorpayLiveKey, isRazorpayTestKey, verifyRazorpayCheckoutSignature, verifyRazorpayWebhookSignature } from '../backend/api/payment-security.js';
import { detectBankFromIfsc, detectUpiBank, maskAccountNumber } from '../src/upi-bank-utils.js';

test('Razorpay test config rejects live keys and missing test mode', () => {
  assert.equal(getRazorpayTestConfig({ RAZORPAY_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_test_abc123', RAZORPAY_KEY_SECRET: 'secret' }).keyId, 'rzp_test_abc123');
  assert.equal(getRazorpayTestConfig({ RAZORPAY_MODE: 'live', RAZORPAY_KEY_ID: 'rzp_live_abc123', RAZORPAY_KEY_SECRET: 'secret' }), null);
  assert.equal(getRazorpayTestConfig({ RAZORPAY_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_live_abc123', RAZORPAY_KEY_SECRET: 'secret' }), null);
  assert.equal(getRazorpayTestConfig({ RAZORPAY_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_test_abc123' }), null);
  assert.equal(isRazorpayTestKey('rzp_test_abc123'), true);
  assert.equal(isRazorpayTestKey('rzp_live_abc123'), false);
  assert.equal(isRazorpayLiveKey('rzp_live_abc123'), true);
  assert.equal(getRazorpayConfig({ RAZORPAY_MODE: 'live', RAZORPAY_KEY_ID: 'rzp_live_abc123', RAZORPAY_KEY_SECRET: 'secret' }).mode, 'live');
  assert.equal(getRazorpayConfig({ RAZORPAY_MODE: 'test', RAZORPAY_KEY_ID: 'rzp_test_abc123', RAZORPAY_KEY_SECRET: 'secret' }).mode, 'test');
  assert.equal(getRazorpayConfig({ RAZORPAY_MODE: 'live', RAZORPAY_KEY_ID: 'rzp_test_abc123', RAZORPAY_KEY_SECRET: 'secret' }), null);
});

test('checkout HMAC is bound to the exact provider order and payment IDs', () => {
  const secret = 'sandbox-only-secret';
  const signature = createHmac('sha256', secret).update('order_123|pay_456').digest('hex');
  assert.equal(verifyRazorpayCheckoutSignature('order_123', 'pay_456', signature, secret), true);
  assert.equal(verifyRazorpayCheckoutSignature('order_123', 'pay_other', signature, secret), false);
  assert.equal(verifyRazorpayCheckoutSignature('order_123', 'pay_456', signature, ''), false);
});

test('webhook HMAC requires raw bytes and rejects payload tampering', () => {
  const secret = 'webhook-test-secret';
  const body = Buffer.from('{"event":"payment.captured"}');
  const signature = createHmac('sha256', secret).update(body).digest('hex');
  assert.equal(verifyRazorpayWebhookSignature(body, signature, secret), true);
  assert.equal(verifyRazorpayWebhookSignature(Buffer.from('{"event":"payment.failed"}'), signature, secret), false);
  assert.equal(verifyRazorpayWebhookSignature(body.toString('utf8'), signature, secret), false);
});

test('payment API and migration keep writes server-side and scope reads to project members', async () => {
  const [orderApi, verifyApi, webhookApi, migration, adminApi] = await Promise.all([
    readFile(new URL('../backend/api/payment-order.js', import.meta.url), 'utf8'),
    readFile(new URL('../backend/api/payment-verify.js', import.meta.url), 'utf8'),
    readFile(new URL('../api/payment-webhook.js', import.meta.url), 'utf8'),
    readFile(new URL('../supabase/payments.sql', import.meta.url), 'utf8'),
    readFile(new URL('../api/admin-payments.js', import.meta.url), 'utf8'),
  ]);
  assert.match(orderApi, /eq\('client_id', user\.id\)/);
  assert.match(orderApi, /proposal\.proposed_amount/);
  assert.doesNotMatch(orderApi, /req\.body\.amount/);
  assert.match(verifyApi, /payment\.status !== 'captured'/);
  assert.match(webhookApi, /api: \{ bodyParser: false \}/);
  assert.match(webhookApi, /verifyRazorpayWebhookSignature\(body, signature, webhookSecret\)/);
  assert.match(migration, /unique \(client_id, request_key\)/i);
  assert.match(migration, /provider_event_id text primary key/i);
  assert.match(migration, /client_id = \(select auth\.uid\(\)\) or freelancer_id = \(select auth\.uid\(\)\)/i);
  assert.match(migration, /revoke all on public\.payment_transactions from anon/i);
  assert.match(migration, /to service_role/i);
  assert.match(adminApi, /isConfiguredMasterAdmin\(data\.user, ownerEmail\)/);
});

test('UPI handle and IFSC helpers detect banks and mask account numbers', () => {
  const icici = detectUpiBank('narvex@okicici');
  assert.equal(icici.valid, true);
  assert.equal(icici.bank, 'ICICI Bank');
  assert.equal(icici.provider, 'Google Pay');

  const sbi = detectUpiBank('user@oksbi');
  assert.equal(sbi.valid, true);
  assert.equal(sbi.bank, 'State Bank of India');

  const ifsc = detectBankFromIfsc('hdfc0001234');
  assert.equal(ifsc.valid, true);
  assert.equal(ifsc.ifsc, 'HDFC0001234');
  assert.equal(ifsc.bank, 'HDFC Bank');

  assert.equal(maskAccountNumber('123456789012'), '9012');
  assert.equal(maskAccountNumber('12345'), '');
});
