const rtf = typeof Intl !== 'undefined' ? new Intl.RelativeTimeFormat('vi', { numeric: 'auto' }) : null;

export function timeAgo(iso: string | null | undefined, now = Date.now()): string {
  if (!iso) return '';
  const sec = Math.round((new Date(iso).getTime() - now) / 1000);
  const abs = Math.abs(sec);
  if (abs < 45) return 'vừa xong';
  if (!rtf) return new Date(iso).toLocaleString('vi-VN');
  const steps: [number, Intl.RelativeTimeFormatUnit, number][] = [
    [3600, 'minute', 60], [86400, 'hour', 3600], [604800, 'day', 86400], [2629800, 'week', 604800], [31557600, 'month', 2629800],
  ];
  for (const [limit, unit, div] of steps) if (abs < limit) return rtf.format(Math.round(sec / div), unit);
  return rtf.format(Math.round(sec / 31557600), 'year');
}

export const dateTime = (iso: string) => new Date(iso).toLocaleString('vi-VN', { dateStyle: 'medium', timeStyle: 'short' });
export const dateOnly = (iso: string) => new Date(iso).toLocaleDateString('vi-VN');

export function bytes(n: number): string {
  if (!Number.isFinite(n) || n < 0) return '';
  if (n < 1024) return `${n} B`;
  const u = ['KB', 'MB', 'GB', 'TB'];
  let v = n / 1024; let i = 0;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 ? 1 : 0)} ${u[i]}`;
}

export const initials = (name: string) => name.split(/\s+/).filter(Boolean).slice(-2).map((w) => w[0]?.toUpperCase()).join('');
