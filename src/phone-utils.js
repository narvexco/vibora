import { AsYouType, getCountries, getCountryCallingCode, parsePhoneNumberFromString } from 'libphonenumber-js';

const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
const countryList = getCountries().map((country) => ({
  country,
  name: regionNames.of(country) || country,
  callingCode: getCountryCallingCode(country),
})).sort((left, right) => left.country === right.country ? 0 : left.country === 'IN' ? -1 : right.country === 'IN' ? 1 : left.name.localeCompare(right.name));

export function internationalPhoneOptions(selectedCountry = 'IN') {
  return countryList.map(({ country, name, callingCode }) => `<option value="${country}"${country === selectedCountry ? ' selected' : ''}>${name} (+${callingCode})</option>`).join('');
}

function asInternational(value) {
  const input = String(value ?? '').trim();
  if (!input) return '';
  if (input.startsWith('+')) return input;
  const digits = input.replace(/\D/g, '');
  // Older Vibora records stored 91 plus an Indian mobile number without the +.
  if (/^91[6-9]\d{9}$/.test(digits)) return `+${digits}`;
  return input;
}

export function readPhoneInput(value, fallbackCountry = 'IN') {
  const raw = String(value ?? '').trim();
  if (!raw) return { country: fallbackCountry, nationalNumber: '' };
  const parsed = parsePhoneNumberFromString(asInternational(raw), fallbackCountry);
  if (!parsed) return { country: fallbackCountry, nationalNumber: raw };
  return { country: parsed.country || fallbackCountry, nationalNumber: parsed.formatNational() };
}

export function formatNationalPhoneInput(value, country = 'IN') {
  const raw = String(value ?? '').trim();
  if (!raw || raw.startsWith('+')) return raw;
  return new AsYouType(country).input(raw);
}

export function normalizeWhatsAppNumber(value, country = 'IN') {
  const parsed = parsePhoneNumberFromString(asInternational(value), country);
  return parsed?.isValid() ? parsed.number : '';
}

export function whatsappDigits(e164) {
  return String(e164 || '').replace(/\D/g, '').slice(0, 15);
}
