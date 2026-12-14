// Shared UPI VPA & IFSC bank detection and validation helpers.

export const UPI_VPA_PATTERN = /^[A-Za-z0-9._-]{2,64}@[A-Za-z][A-Za-z0-9.-]{1,30}$/;
export const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/;

const UPI_HANDLES = {
  okicici: { bank: 'ICICI Bank', provider: 'Google Pay' },
  icici: { bank: 'ICICI Bank', provider: 'iMobile / ICICI UPI' },
  okhdfcbank: { bank: 'HDFC Bank', provider: 'Google Pay' },
  hdfcbank: { bank: 'HDFC Bank', provider: 'HDFC PayZapp' },
  oksbi: { bank: 'State Bank of India', provider: 'Google Pay' },
  sbi: { bank: 'State Bank of India', provider: 'BHIM SBI Pay' },
  okaxis: { bank: 'Axis Bank', provider: 'Google Pay' },
  axisbank: { bank: 'Axis Bank', provider: 'Axis Mobile' },
  axl: { bank: 'Axis Bank', provider: 'PhonePe' },
  ybl: { bank: 'Yes Bank', provider: 'PhonePe' },
  ibl: { bank: 'ICICI Bank', provider: 'PhonePe' },
  paytm: { bank: 'Paytm Payments / Partner Bank', provider: 'Paytm' },
  pthdfc: { bank: 'HDFC Bank', provider: 'Paytm' },
  ptaxis: { bank: 'Axis Bank', provider: 'Paytm' },
  ptsbi: { bank: 'State Bank of India', provider: 'Paytm' },
  ptyes: { bank: 'Yes Bank', provider: 'Paytm' },
  apl: { bank: 'Axis Bank', provider: 'Amazon Pay' },
  yapl: { bank: 'Yes Bank', provider: 'Amazon Pay' },
  rapl: { bank: 'RBL Bank', provider: 'Amazon Pay' },
  kotak: { bank: 'Kotak Mahindra Bank', provider: 'Kotak 811' },
  indus: { bank: 'IndusInd Bank', provider: 'IndusPay' },
  barodampay: { bank: 'Bank of Baroda', provider: 'bob World' },
  pnb: { bank: 'Punjab National Bank', provider: 'PNB One' },
  cnrb: { bank: 'Canara Bank', provider: 'Canara ai1' },
  unionbank: { bank: 'Union Bank of India', provider: 'Vyom' },
  idfcfirst: { bank: 'IDFC FIRST Bank', provider: 'IDFC Mobile' },
  federal: { bank: 'Federal Bank', provider: 'FedMobile' },
  upi: { bank: 'NPCI BHIM Network', provider: 'BHIM UPI' },
  cred: { bank: 'Axis / Partner Bank', provider: 'CRED Pay' },
  fam: { bank: 'IDFC FIRST / Partner Bank', provider: 'FamPay' },
  airtel: { bank: 'Airtel Payments Bank', provider: 'Airtel Thanks' },
  jio: { bank: 'Jio Payments Bank', provider: 'JioPay' },
};

const IFSC_BANK_PREFIXES = {
  SBIN: 'State Bank of India',
  HDFC: 'HDFC Bank',
  ICIC: 'ICICI Bank',
  UTIB: 'Axis Bank',
  KKBK: 'Kotak Mahindra Bank',
  PUNB: 'Punjab National Bank',
  BARB: 'Bank of Baroda',
  CNRB: 'Canara Bank',
  UBIN: 'Union Bank of India',
  IDIB: 'Indian Bank',
  YESB: 'Yes Bank',
  INDB: 'IndusInd Bank',
  FDRL: 'Federal Bank',
  IDFB: 'IDFC FIRST Bank',
  RATN: 'RBL Bank',
  BKID: 'Bank of India',
  CBIN: 'Central Bank of India',
  MAHB: 'Bank of Maharashtra',
  IOBA: 'Indian Overseas Bank',
  UCBA: 'UCO Bank',
  PSIB: 'Punjab & Sind Bank',
  AIRP: 'Airtel Payments Bank',
  PYTM: 'Paytm Payments Bank',
  JIOP: 'Jio Payments Bank',
  SCBL: 'Standard Chartered Bank',
  CITI: 'Citibank',
  HSBC: 'HSBC India',
  DBSS: 'DBS Bank India',
};

export function detectUpiBank(rawVpa) {
  const vpa = String(rawVpa || '').trim().toLowerCase();
  if (!vpa || !vpa.includes('@')) return { valid: false, vpa, handle: '', bank: '', provider: '' };
  const valid = UPI_VPA_PATTERN.test(vpa);
  const handle = vpa.split('@')[1] || '';
  const exact = UPI_HANDLES[handle];
  if (exact) {
    return { valid, vpa, handle, bank: exact.bank, provider: exact.provider };
  }
  const fuzzy = Object.entries(UPI_HANDLES).find(([key]) => handle.includes(key));
  return {
    valid,
    vpa,
    handle,
    bank: fuzzy ? fuzzy[1].bank : (valid ? `${handle.toUpperCase()} UPI Bank` : ''),
    provider: fuzzy ? fuzzy[1].provider : (valid ? 'UPI Network' : ''),
  };
}

export function detectBankFromIfsc(rawIfsc) {
  const ifsc = String(rawIfsc || '').trim().toUpperCase();
  const valid = IFSC_PATTERN.test(ifsc);
  const prefix = ifsc.slice(0, 4);
  return {
    valid,
    ifsc,
    prefix,
    bank: IFSC_BANK_PREFIXES[prefix] || '',
  };
}

export function maskAccountNumber(rawNumber) {
  const digits = String(rawNumber || '').replace(/\D/g, '');
  if (digits.length < 9 || digits.length > 18) return '';
  return digits.slice(-4);
}
