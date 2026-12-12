export function toIndianMobileInput(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.startsWith('0091') && digits.length > 10) digits = digits.slice(4);
  else if (digits.startsWith('91') && digits.length > 10) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length > 10) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function normalizeIndianWhatsApp(value) {
  const mobile = toIndianMobileInput(value);
  return /^[6-9]\d{9}$/.test(mobile) ? `91${mobile}` : '';
}
