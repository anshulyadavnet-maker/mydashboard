export interface MonthColorInfo {
  index: number; // 0 = Jan .. 11 = Dec
  short: string; // JAN .. DEC
  name: string;  // January .. December
  hex: string;   // Automatic month color
}

export const MONTH_COLORS: readonly MonthColorInfo[] = [
  { index: 0,  short: 'JAN', name: 'January',   hex: '#e91e63' }, // Pink / Magenta
  { index: 1,  short: 'FEB', name: 'February',  hex: '#e53935' }, // Red
  { index: 2,  short: 'MAR', name: 'March',     hex: '#f4511e' }, // Deep Orange
  { index: 3,  short: 'APR', name: 'April',     hex: '#fb8c00' }, // Orange
  { index: 4,  short: 'MAY', name: 'May',       hex: '#f9a825' }, // Golden Yellow
  { index: 5,  short: 'JUN', name: 'June',      hex: '#7cb342' }, // Light Green
  { index: 6,  short: 'JUL', name: 'July',      hex: '#4caf50' }, // Green
  { index: 7,  short: 'AUG', name: 'August',    hex: '#009688' }, // Teal
  { index: 8,  short: 'SEP', name: 'September', hex: '#00acc1' }, // Cyan
  { index: 9,  short: 'OCT', name: 'October',   hex: '#1e88e5' }, // Blue
  { index: 10, short: 'NOV', name: 'November',  hex: '#6a1b9a' }, // Purple
  { index: 11, short: 'DEC', name: 'December',  hex: '#3949ab' }, // Indigo
] as const;

export function parseNoteDate(dateStr?: string | null): Date {
  if (!dateStr) return new Date();
  const normalized = dateStr.includes('T') ? dateStr : dateStr.replace(' ', 'T') + 'Z';
  const parsed = new Date(normalized);
  return isNaN(parsed.getTime()) ? new Date() : parsed;
}

export function getNoteDatePartsIST(dateInput?: string | Date | null): {
  monthIndex: number;
  monthShort: string;
  monthName: string;
  day: string;
  year: string;
  color: string;
} {
  const date = dateInput instanceof Date ? dateInput : parseNoteDate(dateInput);
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: 'numeric',
    day: '2-digit',
  }).formatToParts(date);

  const partMap = Object.fromEntries(parts.map((p) => [p.type, p.value]));
  const monthNum = parseInt(partMap.month || '1', 10);
  const monthIndex = Math.min(11, Math.max(0, (isNaN(monthNum) ? 1 : monthNum) - 1));
  const info = MONTH_COLORS[monthIndex];

  return {
    monthIndex,
    monthShort: info.short,
    monthName: info.name,
    day: String(partMap.day || '01').padStart(2, '0'),
    year: String(partMap.year || date.getUTCFullYear()),
    color: info.hex,
  };
}

export function getMonthColorForDate(dateInput?: string | Date | null): string {
  return getNoteDatePartsIST(dateInput).color;
}
