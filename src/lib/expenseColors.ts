export interface WeekdayColorInfo {
  index: number; // 0 = Sunday .. 6 = Saturday
  short: string; // SUN .. SAT
  name: string;  // Sunday .. Saturday
  hex: string;   // Automatic weekday color
}

export const WEEKDAY_COLORS: readonly WeekdayColorInfo[] = [
  { index: 0, short: 'SUN', name: 'Sunday',    hex: '#e53935' }, // Red
  { index: 1, short: 'MON', name: 'Monday',    hex: '#1e88e5' }, // Blue
  { index: 2, short: 'TUE', name: 'Tuesday',   hex: '#f4511e' }, // Deep Orange
  { index: 3, short: 'WED', name: 'Wednesday', hex: '#43a047' }, // Green
  { index: 4, short: 'THU', name: 'Thursday',  hex: '#f9a825' }, // Golden Yellow
  { index: 5, short: 'FRI', name: 'Friday',    hex: '#00acc1' }, // Cyan
  { index: 6, short: 'SAT', name: 'Saturday',  hex: '#8e24aa' }, // Purple
] as const;

export function getWeekdayInfo(dateStr?: string | null): WeekdayColorInfo {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    const dt = new Date(`${dateStr.trim()}T00:00:00Z`);
    if (!isNaN(dt.getTime())) {
      return WEEKDAY_COLORS[dt.getUTCDay()];
    }
  }
  const nowParts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const partMap = Object.fromEntries(nowParts.map((p) => [p.type, p.value]));
  const istToday = new Date(`${partMap.year}-${partMap.month}-${partMap.day}T00:00:00Z`);
  return WEEKDAY_COLORS[istToday.getUTCDay()];
}

export function getWeekdayColorForDate(dateStr?: string | null): string {
  return getWeekdayInfo(dateStr).hex;
}

export function isLightHex(hex: string): boolean {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return (r * 299 + g * 587 + b * 114) / 1000 > 175;
}
