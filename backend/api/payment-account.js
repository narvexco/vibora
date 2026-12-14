import { createClient } from '@supabase/supabase-js';
import { getRazorpayConfig, paymentJson, paymentRateLimit, validJsonBody } from './payment-common.js';
import { extractBearerToken, getSupabaseSecretKey } from './security-policy.js';
import { detectBankFromIfsc, detectUpiBank, IFSC_PATTERN, maskAccountNumber, UPI_VPA_PATTERN } from '../../src/upi-bank-utils.js';

const authOptions = { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } };
const optionalCols = new Set(['42703', 'PGRST204']);

function cleanText(value, max = 120) {
  if (typeof value !== 'string') return '';
  return value.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
}

async function getMemberAuth(req) {
  const url = String(process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').trim().replace(/\/$/, '');
  const publicKey = String(
    process.env.SUPABASE_ANON_KEY
      || process.env.SUPABASE_PUBLISHABLE_KEY
      || process.env.VITE_SUPABASE_ANON_KEY
      || process.env.VITE_SUPABASE_PUBLISHABLE_KEY
      || '',
  ).trim();
  const secretKey = getSupabaseSecretKey();
  if (!url || !secretKey) return { error: { status: 503, message: 'Payment account service is not configured.' } };

  const token = extractBearerToken(req.headers.authorization);
  if (!token) return { error: { status: 401, message: 'Sign in required.' } };

  const admin = createClient(url, secretKey, authOptions);
  let userData;
  let authError;
  if (publicKey) {
    const publicClient = createClient(url, publicKey, authOptions);
    ({ data: userData, error: authError } = await publicClient.auth.getUser(token));
  }
  const isInvalidApiKey = Number(authError?.status) === 401
    && String(authError?.message || '').toLowerCase().includes('invalid api key');
  if (!publicKey || isInvalidApiKey) {
    ({ data: userData, error: authError } = await admin.auth.getUser(token));
  }
  const user = userData?.user;
  if (authError || !user) return { error: { status: 401, message: 'Your sign-in has expired. Sign in again.' } };

  const { data: profile, error: profErr } = await admin.from('profiles').select('role, display_name').eq('id', user.id).maybeSingle();
  if (profErr) return { error: { status: 503, message: 'Account role could not be verified.' } };
  if (!['client', 'freelancer'].includes(profile?.role)) {
    return { error: { status: 403, message: 'Client or freelancer account required.' } };
  }
  return { admin, user, role: profile.role, displayName: profile.display_name || user.email?.split('@')[0] || 'Vibora member' };
}

async function verifyVpaWithRazorpay(vpa, config) {
  if (!config) return { providerVerified: false, customerName: '' };
  try {
    const resp = await fetch('https://api.razorpay.com/v1/payments/validate/vpa', {
      method: 'POST',
      headers: {
        Authorization: `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ vpa }),
      signal: AbortSignal.timeout(7000),
    });
    const data = await resp.json().catch(() => ({}));
    if (resp.ok && data.success === true) {
      return { providerVerified: true, customerName: cleanText(String(data.customer_name || ''), 100) };
    }
    if (resp.status === 400 && data?.error?.description) {
      return { providerVerified: false, invalidReason: cleanText(String(data.error.description), 140), customerName: '' };
    }
  } catch { /* fallback to handle detection */ }
  return { providerVerified: false, customerName: '' };
}

async function lookupIfscDirectory(ifsc) {
  const local = detectBankFromIfsc(ifsc);
  if (!local.valid) return { valid: false, ifsc, bank: '', branch: '', city: '' };
  try {
    const resp = await fetch(`https://ifsc.razorpay.com/${encodeURIComponent(ifsc)}`, { signal: AbortSignal.timeout(6000) });
    if (resp.ok) {
      const info = await resp.json().catch(() => null);
      if (info && info.BANK) {
        return {
          valid: true,
          ifsc,
          bank: cleanText(String(info.BANK), 100),
          branch: cleanText(String(info.BRANCH || ''), 100),
          city: cleanText(String(info.CITY || ''), 60),
        };
      }
    } else if (resp.status === 404) {
      return { valid: false, ifsc, bank: '', branch: '', city: '', notFound: true };
    }
  } catch { /* fallback to IFSC bank prefix map */ }
  return { valid: true, ifsc, bank: local.bank || 'Verified Indian Bank', branch: '', city: '' };
}

async function createRazorpayFundAccount({ holderName, accountNumber, ifsc, email, config }) {
  if (!config || !process.env.RAZORPAYX_ACCOUNT_NUMBER) return '';
  try {
    const authHeader = `Basic ${Buffer.from(`${config.keyId}:${config.keySecret}`).toString('base64')}`;
    const contactResp = await fetch('https://api.razorpay.com/v1/contacts', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: holderName, email: email || undefined, type: 'vendor' }),
      signal: AbortSignal.timeout(7000),
    });
    const contact = await contactResp.json().catch(() => ({}));
    if (!contactResp.ok || !contact.id) return '';
    const faResp = await fetch('https://api.razorpay.com/v1/fund_accounts', {
      method: 'POST',
      headers: { Authorization: authHeader, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contact_id: contact.id,
        account_type: 'bank_account',
        bank_account: { name: holderName, ifsc, account_number: accountNumber },
      }),
      signal: AbortSignal.timeout(7000),
    });
    const fa = await faResp.json().catch(() => ({}));
    return faResp.ok && typeof fa.id === 'string' ? fa.id : '';
  } catch {
    return '';
  }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  if (!['GET', 'POST'].includes(req.method)) {
    res.setHeader('Allow', 'GET, POST');
    return paymentJson(res, 405, { error: 'Method not allowed.' });
  }
  if (!paymentRateLimit(req, 'payment-account', 40)) {
    res.setHeader('Retry-After', '60');
    return paymentJson(res, 429, { error: 'Too many requests. Wait a minute and try again.' });
  }

  const auth = await getMemberAuth(req);
  if (auth.error) return paymentJson(res, auth.error.status, { error: auth.error.message });
  const { admin, user, role } = auth;

  try {
    if (req.method === 'GET') {
      const { data, error } = await admin.from('vibora_payment_preferences').select('*').eq('user_id', user.id).maybeSingle();
      if (error) {
        if (['42P01', 'PGRST205'].includes(error.code)) {
          return paymentJson(res, 200, { schemaReady: false, preference: null });
        }
        throw error;
      }
      return paymentJson(res, 200, {
        schemaReady: true,
        bankColumnsReady: data ? Object.hasOwn(data, 'bank_ifsc') : true,
        preference: data || null,
      });
    }

    if (!validJsonBody(req, res, 4096)) return;
    const action = req.body?.action;

    if (action === 'lookup_ifsc') {
      const ifsc = String(req.body?.ifsc || '').trim().toUpperCase();
      const details = await lookupIfscDirectory(ifsc);
      if (!details.valid) return paymentJson(res, 400, { error: details.notFound ? 'IFSC code not found in RBI directory.' : 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).' });
      return paymentJson(res, 200, details);
    }

    if (action === 'save_upi') {
      const vpa = String(req.body?.upi_vpa || '').trim().toLowerCase();
      if (!UPI_VPA_PATTERN.test(vpa)) {
        return paymentJson(res, 400, { error: 'Enter a valid UPI ID such as name@okicici or name@ybl.' });
      }
      const detected = detectUpiBank(vpa);
      const config = getRazorpayConfig();
      const verified = await verifyVpaWithRazorpay(vpa, config);
      if (verified.invalidReason) {
        return paymentJson(res, 400, { error: `UPI ID could not be verified: ${verified.invalidReason}` });
      }

      const fullPayload = {
        user_id: user.id,
        account_role: role,
        upi_vpa: vpa,
        upi_bank_name: detected.bank,
        upi_verified_name: verified.customerName || null,
        updated_at: new Date().toISOString(),
      };
      let { data: saved, error } = await admin.from('vibora_payment_preferences').upsert(fullPayload, { onConflict: 'user_id' }).select('*').single();
      if (error && optionalCols.has(error.code)) {
        ({ data: saved, error } = await admin.from('vibora_payment_preferences').upsert({
          user_id: user.id,
          account_role: role,
          upi_vpa: vpa,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' }).select('*').single());
      }
      if (error) throw error;

      return paymentJson(res, 200, {
        saved: true,
        detected,
        providerVerified: verified.providerVerified,
        customerName: verified.customerName || '',
        preference: saved,
      });
    }

    if (action === 'remove_upi') {
      const { data: saved, error } = await admin
        .from('vibora_payment_preferences')
        .upsert({
          user_id: user.id,
          account_role: role,
          upi_vpa: null,
          upi_bank_name: null,
          upi_verified_name: null,
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error && optionalCols.has(error.code)) {
        const fallback = await admin
          .from('vibora_payment_preferences')
          .upsert({ user_id: user.id, account_role: role, upi_vpa: null, updated_at: new Date().toISOString() }, { onConflict: 'user_id' })
          .select('*')
          .single();
        if (fallback.error) throw fallback.error;
        return paymentJson(res, 200, { removed: true, preference: fallback.data });
      }
      if (error) throw error;
      return paymentJson(res, 200, { removed: true, preference: saved });
    }

    if (action === 'link_bank') {
      const holderName = cleanText(req.body?.account_holder || '', 100);
      const accountNumber = String(req.body?.account_number || '').replace(/\s+/g, '');
      const confirmNumber = String(req.body?.confirm_account_number || '').replace(/\s+/g, '');
      const ifsc = String(req.body?.ifsc || '').trim().toUpperCase();

      if (holderName.length < 2) return paymentJson(res, 400, { error: 'Enter the bank account holder name.' });
      const last4 = maskAccountNumber(accountNumber);
      if (!last4) return paymentJson(res, 400, { error: 'Enter a valid bank account number (9 to 18 digits).' });
      if (confirmNumber && accountNumber !== confirmNumber) {
        return paymentJson(res, 400, { error: 'Account numbers do not match.' });
      }
      if (!IFSC_PATTERN.test(ifsc)) return paymentJson(res, 400, { error: 'Enter a valid 11-character IFSC code (e.g. SBIN0001234).' });

      const ifscInfo = await lookupIfscDirectory(ifsc);
      if (!ifscInfo.valid) return paymentJson(res, 400, { error: 'IFSC code could not be verified. Check the code and try again.' });

      const config = getRazorpayConfig();
      const fundAccountId = await createRazorpayFundAccount({
        holderName,
        accountNumber,
        ifsc,
        email: user.email || '',
        config,
      });

      const { data: saved, error } = await admin
        .from('vibora_payment_preferences')
        .upsert({
          user_id: user.id,
          account_role: role,
          bank_account_holder: holderName,
          bank_name: ifscInfo.bank,
          bank_branch: ifscInfo.branch || ifscInfo.city || null,
          bank_ifsc: ifsc,
          bank_account_last4: last4,
          razorpay_fund_account_id: fundAccountId || null,
          bank_linked_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        }, { onConflict: 'user_id' })
        .select('*')
        .single();
      if (error) {
        if (optionalCols.has(error.code)) {
          return paymentJson(res, 503, { error: 'Run supabase/vibora-pay-bank.sql in Supabase SQL Editor to enable direct bank account linking.' });
        }
        throw error;
      }
      return paymentJson(res, 200, { linked: true, bankInfo: ifscInfo, preference: saved });
    }

    if (action === 'remove_bank') {
      const { data: saved, error } = await admin
        .from('vibora_payment_preferences')
        .update({
          bank_account_holder: null,
          bank_name: null,
          bank_branch: null,
          bank_ifsc: null,
          bank_account_last4: null,
          razorpay_fund_account_id: null,
          bank_linked_at: null,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', user.id)
        .select('*')
        .maybeSingle();
      if (error && !optionalCols.has(error.code)) throw error;
      return paymentJson(res, 200, { removed: true, preference: saved || null });
    }

    return paymentJson(res, 400, { error: 'Unsupported payment account action.' });
  } catch (error) {
    console.error(JSON.stringify({ event: 'payment_account.error', code: error?.code || 'unknown' }));
    return paymentJson(res, 503, { error: 'Payment account update failed. Apply supabase/vibora-pay.sql and vibora-pay-bank.sql, then retry.' });
  }
}
