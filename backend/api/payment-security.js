import { createHmac, timingSafeEqual } from 'node:crypto';

function matchesHmac(message, secret, signature) {
  if (typeof secret !== 'string' || !secret || typeof signature !== 'string' || !/^[a-f0-9]{64}$/i.test(signature)) return false;
  const expected = createHmac('sha256', secret).update(message).digest();
  const supplied = Buffer.from(signature, 'hex');
  return supplied.length === expected.length && timingSafeEqual(supplied, expected);
}

export function verifyRazorpayCheckoutSignature(orderId, paymentId, signature, secret) {
  if (typeof orderId !== 'string' || typeof paymentId !== 'string') return false;
  return matchesHmac(`${orderId}|${paymentId}`, secret, signature);
}

export function verifyRazorpayWebhookSignature(rawBody, signature, secret) {
  if (!Buffer.isBuffer(rawBody)) return false;
  return matchesHmac(rawBody, secret, signature);
}

export function isRazorpayTestKey(keyId) {
  return typeof keyId === 'string' && /^rzp_test_[A-Za-z0-9]+$/.test(keyId);
}

export function isRazorpayLiveKey(keyId) {
  return typeof keyId === 'string' && /^rzp_live_[A-Za-z0-9]+$/.test(keyId);
}
