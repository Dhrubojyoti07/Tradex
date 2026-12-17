export function formatMinorInr(minor, { withSign = false, showSymbol = true } = {}) {
  if (typeof minor !== 'number' || !Number.isFinite(minor)) {
    return '—';
  }
  const rupees = minor / 100;
  const absFormatted = Math.abs(rupees).toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const prefix = minor < 0 ? '-' : withSign && minor > 0 ? '+' : '';
  return `${prefix}${showSymbol ? '₹' : ''}${absFormatted}`;
}

export function minorToInputRupees(minor) {
  if (typeof minor !== 'number' || !Number.isFinite(minor) || minor <= 0) {
    return '';
  }
  return (minor / 100).toFixed(2);
}

export function inputRupeesToMinor(rupeeStr) {
  if (rupeeStr === null || rupeeStr === undefined) {
    return null;
  }
  const trimmed = String(rupeeStr).trim();
  if (!trimmed || !/^\d+(\.\d{1,2})?$/.test(trimmed)) {
    return null;
  }
  const [whole, frac = ''] = trimmed.split('.');
  const paddedFrac = (frac + '00').slice(0, 2);
  const minor = Number(whole) * 100 + Number(paddedFrac);
  return Number.isSafeInteger(minor) && minor > 0 ? minor : null;
}

export function formatDateTime(value) {
  if (!value) {
    return '—';
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '—';
  }
  return date.toLocaleString('en-IN', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
}
