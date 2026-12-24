/**
 * Local-timezone date helpers (Paris-safe, zero UTC midnight shift)
 * and recursive Firestore payload sanitization.
 */

export const toLocalDateStr = (d: Date = new Date()): string => {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const parseLocalDate = (iso: string): Date => {
  if (!iso) return new Date();
  const match = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (match) {
    return new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  }
  const fallback = new Date(iso);
  return isNaN(fallback.getTime()) ? new Date() : fallback;
};

export const addLocalDays = (iso: string, days: number): string => {
  const d = parseLocalDate(iso);
  d.setDate(d.getDate() + days);
  return toLocalDateStr(d);
};

export const getISOWeekAndYear = (date: Date): { week: number; year: number } => {
  const utc = new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()));
  utc.setUTCDate(utc.getUTCDate() + 4 - (utc.getUTCDay() || 7));
  const isoYear = utc.getUTCFullYear();
  const yearStart = new Date(Date.UTC(isoYear, 0, 1));
  const week = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return { week, year: isoYear };
};

/**
 * Relative cinema shooting week (skips Week 0: S-1 precedes S1).
 */
export const getRelativeWeekNumber = (isoDate: string, shootingStartDate?: string): number | null => {
  if (!shootingStartDate || !isoDate) return null;
  const startMatch = shootingStartDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  const targetMatch = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (!startMatch || !targetMatch) return null;

  const start = new Date(Date.UTC(Number(startMatch[1]), Number(startMatch[2]) - 1, Number(startMatch[3])));
  const startDow = start.getUTCDay() || 7;
  start.setUTCDate(start.getUTCDate() - (startDow - 1));

  const target = new Date(Date.UTC(Number(targetMatch[1]), Number(targetMatch[2]) - 1, Number(targetMatch[3])));
  const diffDays = Math.floor((target.getTime() - start.getTime()) / 86400000);
  return diffDays >= 0 ? Math.floor(diffDays / 7) + 1 : Math.floor(diffDays / 7);
};

/**
 * Recursively strips `undefined` keys from plain objects & arrays before writing to Firestore.
 */
export const stripUndefinedDeep = <T>(value: T): T => {
  if (value === null || value === undefined) return value;
  if (value instanceof Date) return value;
  if (typeof value === 'object' && typeof (value as any).toDate === 'function') return value;
  if (Array.isArray(value)) {
    return value
      .filter((item) => item !== undefined)
      .map((item) => stripUndefinedDeep(item)) as unknown as T;
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    Object.entries(value as Record<string, unknown>).forEach(([k, v]) => {
      if (v !== undefined) {
        out[k] = stripUndefinedDeep(v);
      }
    });
    return out as T;
  }
  return value;
};
