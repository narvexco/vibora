import { detectBankFromIfsc, detectUpiBank, IFSC_PATTERN, maskAccountNumber, UPI_VPA_PATTERN } from './upi-bank-utils.js';

function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function mountPaymentAccountWidget({
  container,
  supabase,
  user,
  role,
  onToast,
}) {
  if (!container || !supabase || !user) return;
  const isClient = role === 'client';

  container.innerHTML = `
    <div class="${isClient ? 'client-wallet-head' : 'vibora-pay-brand'}">
      <span class="${isClient ? 'client-wallet-mark' : 'vibora-pay-mark'}" aria-hidden="true">₹</span>
      <div>
        <span class="${isClient ? 'projects-eyebrow' : 'public-kicker'}">VIBORA PAY · ${isClient ? 'CLIENT WALLET & BANK' : 'PAYOUT & BANK LINK'}</span>
        <h3>${isClient ? 'Your payment wallet & bank' : 'UPI & direct bank account'}</h3>
        <p>${isClient ? 'Verify a UPI ID (auto-detects your bank) or link a bank account directly.' : 'Add a UPI ID or link your bank account directly to receive project payouts.'}</p>
      </div>
      <span class="${isClient ? 'client-wallet-state' : 'vibora-pay-status'}" data-pay-status>Loading…</span>
    </div>

    <form class="${isClient ? 'client-wallet-form' : 'vibora-pay-form'}" data-upi-form style="margin-top:14px">
      <label>UPI ID <small data-upi-detected style="margin-left:8px;color:#6d28d9;font-weight:600">Type UPI ID to auto-detect bank</small></label>
      <div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">
        <input name="upi_vpa" type="text" inputmode="email" autocomplete="off" maxlength="120" placeholder="yourname@okicici / @ybl / @oksbi" style="flex:1;min-width:200px">
        <button type="submit" class="${isClient ? 'projects-primary' : 'button button--primary'}" data-upi-save>Verify &amp; Save UPI</button>
        <button type="button" class="${isClient ? 'projects-empty-secondary' : 'button button--quiet'}" data-upi-remove hidden>Remove UPI</button>
      </div>
      <p data-upi-feedback role="status" hidden style="margin:6px 0 0;font-size:12px"></p>
    </form>

    <div class="${isClient ? 'client-wallet-bank' : 'vibora-pay-bank'}" style="display:block;margin-top:16px;padding:14px;border-radius:12px;border:1px solid rgba(109,29,58,0.14);background:rgba(255,255,255,0.55)">
      <div style="display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
        <div>
          <b style="display:block;font-size:13px">Direct Bank Account Link</b>
          <small data-bank-summary style="color:#6e5a63">Enter IFSC to auto-detect bank &amp; branch</small>
        </div>
        <div style="display:flex;gap:8px;align-items:center">
          <span data-bank-badge style="padding:4px 9px;border-radius:999px;font-size:10px;font-weight:700;background:#f3e8e5;color:#6d1d3a">NOT LINKED</span>
          <button type="button" class="${isClient ? 'projects-empty-secondary' : 'button button--quiet'}" data-bank-remove hidden style="padding:4px 10px;font-size:11px">Unlink Bank</button>
        </div>
      </div>

      <form data-bank-form style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px">
        <input name="account_holder" required minlength="2" maxlength="100" placeholder="Account holder name" style="padding:8px 10px;border:1px solid rgba(75,48,59,0.2);border-radius:8px">
        <input name="account_number" required inputmode="numeric" minlength="9" maxlength="18" placeholder="Bank account number" style="padding:8px 10px;border:1px solid rgba(75,48,59,0.2);border-radius:8px">
        <input name="confirm_account_number" required inputmode="numeric" minlength="9" maxlength="18" placeholder="Confirm account number" style="padding:8px 10px;border:1px solid rgba(75,48,59,0.2);border-radius:8px">
        <input name="ifsc" required maxlength="11" placeholder="IFSC (e.g. HDFC0001234)" style="padding:8px 10px;border:1px solid rgba(75,48,59,0.2);border-radius:8px;text-transform:uppercase">
        <button type="submit" class="${isClient ? 'projects-primary' : 'button button--primary'}" data-bank-save style="grid-column:1/-1;justify-self:start">Link Bank Account ↗</button>
      </form>
      <p data-bank-feedback role="status" hidden style="margin:8px 0 0;font-size:12px"></p>
    </div>

    <p style="margin:10px 0 0;font-size:11px;opacity:.75">Only masked last-4 digits (••••), IFSC, bank name, and UPI VPA are stored. Never enter a UPI PIN, OTP, or bank password.</p>
  `;

  const statusPill = container.querySelector('[data-pay-status]');
  const upiForm = container.querySelector('[data-upi-form]');
  const upiInput = upiForm.elements.namedItem('upi_vpa');
  const upiDetected = container.querySelector('[data-upi-detected]');
  const upiRemoveBtn = container.querySelector('[data-upi-remove]');
  const upiFeedback = container.querySelector('[data-upi-feedback]');

  const bankForm = container.querySelector('[data-bank-form]');
  const ifscInput = bankForm.elements.namedItem('ifsc');
  const bankSummary = container.querySelector('[data-bank-summary]');
  const bankBadge = container.querySelector('[data-bank-badge]');
  const bankRemoveBtn = container.querySelector('[data-bank-remove]');
  const bankFeedback = container.querySelector('[data-bank-feedback]');

  const showMsg = (el, text, isError = false) => {
    if (!el) return;
    el.hidden = !text;
    el.textContent = text || '';
    el.style.color = isError ? '#b91c1c' : '#047857';
  };

  const getToken = async () => {
    const { data } = await supabase.auth.getSession();
    return data?.session?.access_token || '';
  };

  const updateDetectedUpiLabel = (vpa) => {
    const info = detectUpiBank(vpa);
    if (!vpa.trim()) {
      upiDetected.textContent = 'Type UPI ID to auto-detect bank';
      return;
    }
    if (info.valid) {
      upiDetected.textContent = `Detected: ${info.bank} (${info.provider})`;
    } else if (vpa.includes('@')) {
      upiDetected.textContent = 'Finish UPI handle (e.g. @okicici, @ybl, @oksbi)';
    } else {
      upiDetected.textContent = 'Add @handle (e.g. @okicici, @ybl)';
    }
  };

  const applyPreferenceState = (pref) => {
    const hasUpi = Boolean(pref?.upi_vpa);
    const hasBank = Boolean(pref?.bank_ifsc && pref?.bank_account_last4);
    upiInput.value = pref?.upi_vpa || '';
    upiRemoveBtn.hidden = !hasUpi;
    updateDetectedUpiLabel(upiInput.value);
    if (hasUpi && pref.upi_bank_name) {
      upiDetected.textContent = `Detected: ${pref.upi_bank_name}${pref.upi_verified_name ? ` · Holder: ${pref.upi_verified_name}` : ''}`;
    }

    if (hasBank) {
      bankSummary.textContent = `${pref.bank_name || 'Bank'} (${pref.bank_ifsc}) · Account ••••${pref.bank_account_last4} · ${pref.bank_account_holder || ''}${pref.bank_branch ? ` · ${pref.bank_branch}` : ''}`;
      bankBadge.textContent = 'BANK LINKED ✓';
      bankBadge.style.background = '#d1fae5';
      bankBadge.style.color = '#065f46';
      bankRemoveBtn.hidden = false;
    } else {
      bankSummary.textContent = 'Enter IFSC to auto-detect bank & branch';
      bankBadge.textContent = 'NOT LINKED';
      bankBadge.style.background = '#f3e8e5';
      bankBadge.style.color = '#6d1d3a';
      bankRemoveBtn.hidden = true;
    }

    if (hasUpi && hasBank) {
      statusPill.textContent = 'UPI + Bank linked';
      statusPill.dataset.state = 'ready';
    } else if (hasUpi) {
      statusPill.textContent = 'UPI ID saved';
      statusPill.dataset.state = 'ready';
    } else if (hasBank) {
      statusPill.textContent = 'Bank linked';
      statusPill.dataset.state = 'ready';
    } else {
      statusPill.textContent = 'Not connected';
      statusPill.dataset.state = 'empty';
    }
  };

  const loadPreferences = async () => {
    const token = await getToken();
    if (!token) return;
    try {
      const resp = await fetch('/api/payment-account', { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' });
      const j = await resp.json().catch(() => ({}));
      if (resp.ok && j.schemaReady === false) {
        statusPill.textContent = 'Setup needed';
        showMsg(upiFeedback, 'Run supabase/vibora-pay.sql and vibora-pay-bank.sql in Supabase SQL Editor.', true);
        return;
      }
      if (resp.ok) applyPreferenceState(j.preference);
    } catch {
      statusPill.textContent = 'Offline';
    }
  };

  upiInput.addEventListener('input', () => updateDetectedUpiLabel(upiInput.value));

  ifscInput.addEventListener('input', async () => {
    const val = String(ifscInput.value || '').trim().toUpperCase();
    ifscInput.value = val;
    const local = detectBankFromIfsc(val);
    if (local.bank) {
      bankSummary.textContent = `Detected Bank: ${local.bank}${local.valid ? ' · checking branch…' : ''}`;
    }
    if (IFSC_PATTERN.test(val)) {
      const token = await getToken();
      if (!token) return;
      try {
        const resp = await fetch('/api/payment-account', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ action: 'lookup_ifsc', ifsc: val }),
        });
        const j = await resp.json().catch(() => ({}));
        if (resp.ok && j.bank) {
          bankSummary.textContent = `Detected: ${j.bank}${j.branch ? ` · ${j.branch}` : ''}${j.city ? `, ${j.city}` : ''}`;
        } else if (!resp.ok) {
          bankSummary.textContent = j.error || 'Could not verify IFSC code.';
        }
      } catch { /* ignore */ }
    }
  });

  upiForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const vpa = String(upiInput.value || '').trim().toLowerCase();
    if (!UPI_VPA_PATTERN.test(vpa)) {
      showMsg(upiFeedback, 'Enter a valid UPI ID (e.g. name@okicici or name@ybl), or click Remove UPI.', true);
      upiInput.focus();
      return;
    }
    const btn = upiForm.querySelector('[data-upi-save]');
    btn.disabled = true;
    statusPill.textContent = 'Verifying…';
    showMsg(upiFeedback, '');
    try {
      const token = await getToken();
      const resp = await fetch('/api/payment-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'save_upi', upi_vpa: vpa }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.error || 'Could not verify or save UPI ID.');
      applyPreferenceState(j.preference);
      const bankNote = j.detected?.bank ? ` (${j.detected.bank})` : '';
      const nameNote = j.customerName ? ` · Verified name: ${j.customerName}` : '';
      showMsg(upiFeedback, `UPI ID verified & saved${bankNote}${nameNote}.`);
      onToast?.('UPI ID saved', `${vpa}${bankNote}`);
    } catch (err) {
      showMsg(upiFeedback, err?.message || 'Could not save UPI ID.', true);
      statusPill.textContent = 'Error';
    } finally {
      btn.disabled = false;
    }
  });

  upiRemoveBtn.addEventListener('click', async () => {
    if (!window.confirm('Remove your saved UPI ID?')) return;
    upiRemoveBtn.disabled = true;
    try {
      const token = await getToken();
      const resp = await fetch('/api/payment-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'remove_upi' }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.error || 'Could not remove UPI ID.');
      applyPreferenceState(j.preference);
      showMsg(upiFeedback, 'Your UPI ID was removed.');
      onToast?.('UPI ID removed', 'Saved UPI preference cleared.');
    } catch (err) {
      showMsg(upiFeedback, err?.message || 'Could not remove UPI ID.', true);
    } finally {
      upiRemoveBtn.disabled = false;
    }
  });

  bankForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const fd = new FormData(bankForm);
    const holder = String(fd.get('account_holder') || '').trim();
    const acc = String(fd.get('account_number') || '').replace(/\s+/g, '');
    const conf = String(fd.get('confirm_account_number') || '').replace(/\s+/g, '');
    const ifsc = String(fd.get('ifsc') || '').trim().toUpperCase();

    if (!maskAccountNumber(acc)) {
      showMsg(bankFeedback, 'Enter a valid 9 to 18 digit account number.', true);
      return;
    }
    if (acc !== conf) {
      showMsg(bankFeedback, 'Account numbers do not match.', true);
      return;
    }
    if (!IFSC_PATTERN.test(ifsc)) {
      showMsg(bankFeedback, 'Enter a valid 11-character IFSC code (e.g. HDFC0001234).', true);
      return;
    }
    const btn = bankForm.querySelector('[data-bank-save]');
    btn.disabled = true;
    showMsg(bankFeedback, '');
    try {
      const token = await getToken();
      const resp = await fetch('/api/payment-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'link_bank',
          account_holder: holder,
          account_number: acc,
          confirm_account_number: conf,
          ifsc,
        }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.error || 'Could not link bank account.');
      applyPreferenceState(j.preference);
      bankForm.reset();
      showMsg(bankFeedback, `Bank account linked: ${escapeHtml(j.bankInfo?.bank || 'Verified Bank')} (${ifsc}).`);
      onToast?.('Bank account linked', `${j.bankInfo?.bank || ''} ••••${acc.slice(-4)}`);
    } catch (err) {
      showMsg(bankFeedback, err?.message || 'Could not link bank account.', true);
    } finally {
      btn.disabled = false;
    }
  });

  bankRemoveBtn.addEventListener('click', async () => {
    if (!window.confirm('Unlink your saved bank account?')) return;
    bankRemoveBtn.disabled = true;
    try {
      const token = await getToken();
      const resp = await fetch('/api/payment-account', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action: 'remove_bank' }),
      });
      const j = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(j.error || 'Could not unlink bank account.');
      applyPreferenceState(j.preference);
      showMsg(bankFeedback, 'Bank account unlinked.');
      onToast?.('Bank unlinked', 'Bank account details removed.');
    } catch (err) {
      showMsg(bankFeedback, err?.message || 'Could not unlink bank account.', true);
    } finally {
      bankRemoveBtn.disabled = false;
    }
  });

  void loadPreferences();
}
