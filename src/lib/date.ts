/**
 * Shared date & time parsing/formatting helpers to avoid UTC timezone drift
 * and duplicate implementations across pages.
 */

export function dateOnly(value: string | null | undefined): string {
  if (!value) return '';
  return value.includes('T') ? value.slice(0, 10) : value.slice(0, 10);
}

export function parseLocalDate(value: string): Date {
  const s = dateOnly(value);
  const [y, m, day] = s.split('-').map(Number);
  return new Date(y, m - 1, day);
}

export function formatDateZh(value: string): string {
  if (!value) return '';
  return parseLocalDate(value).toLocaleDateString('zh-TW', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
  });
}

export function formatDateSlash(value: string): string {
  if (!value) return '';
  return dateOnly(value).replace(/-/g, '/');
}

export function formatTimeHHMM(value: string): string {
  if (!value) return '';
  const timeStr = value.includes('T') ? (value.split('T')[1] || '') : value;
  if (!timeStr.includes(':')) return value;
  const parts = timeStr.split(':');
  const h = String(parseInt(parts[0] || '0', 10)).padStart(2, '0');
  const m = String(parseInt(parts[1] || '0', 10)).padStart(2, '0');
  return `${h}:${m}`;
}
