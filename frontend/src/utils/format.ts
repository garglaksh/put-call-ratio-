const inNumber = new Intl.NumberFormat('en-IN');
const inCurrency = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});
const istDateTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  hour12: false,
});
const istShortTime = new Intl.DateTimeFormat('en-IN', {
  timeZone: 'Asia/Kolkata',
  day: '2-digit',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatIndianNumber(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return inNumber.format(Math.round(val));
}

export function formatCompactIndian(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  const sign = val < 0 ? '-' : '';
  const abs = Math.abs(val);
  if (abs >= 1e7) return `${sign}${(abs / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${sign}${(abs / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${sign}${(abs / 1e3).toFixed(1)} K`;
  return `${sign}${abs}`;
}

export function formatInr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return inCurrency.format(val);
}

export function formatIstTimestamp(iso: string | null | undefined): string {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${istDateTime.format(d)} IST`;
}

export function formatIstShort(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return istShortTime.format(d);
}

export function formatRelativeAge(iso: string | null | undefined): string {
  if (!iso) return '';
  const sec = Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 1000));
  if (sec < 5) return 'just now';
  if (sec < 60) return `${sec}s ago`;
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min}m ago`;
  const hrs = Math.floor(min / 60);
  return `${hrs}h ago`;
}

export function toneClasses(tone: string): {
  badge: string;
  border: string;
  text: string;
  bar: string;
} {
  switch (tone) {
    case 'bullish-strong':
      return {
        badge:
          'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
        border: 'border-emerald-500/40',
        text: 'text-emerald-600 dark:text-emerald-400',
        bar: 'bg-emerald-500',
      };
    case 'bullish':
      return {
        badge: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/30',
        border: 'border-teal-500/40',
        text: 'text-teal-600 dark:text-teal-400',
        bar: 'bg-teal-500',
      };
    case 'bearish':
      return {
        badge: 'bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30',
        border: 'border-rose-500/40',
        text: 'text-rose-600 dark:text-rose-400',
        bar: 'bg-rose-500',
      };
    default:
      return {
        badge: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30',
        border: 'border-amber-500/40',
        text: 'text-amber-600 dark:text-amber-400',
        bar: 'bg-amber-500',
      };
  }
}
