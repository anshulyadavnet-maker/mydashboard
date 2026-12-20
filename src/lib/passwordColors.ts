export const PASSWORD_CATEGORY_COLORS: Record<string, string> = {
  social: '#1e88e5',        // Blue
  work: '#3949ab',          // Indigo
  banking: '#2e7d32',       // Green
  finance: '#2e7d32',       // Green
  shopping: '#fb8c00',      // Orange
  entertainment: '#e91e63', // Pink
  streaming: '#e91e63',     // Pink
  email: '#e53935',         // Red
  education: '#8e24aa',     // Purple
  study: '#8e24aa',         // Purple
  government: '#6d4c41',    // Brown
  govt: '#6d4c41',          // Brown
  health: '#00897b',        // Teal
  medical: '#00897b',       // Teal
  travel: '#00acc1',        // Cyan
  dev: '#4f46e5',           // Violet-Indigo
  coding: '#4f46e5',        // Violet-Indigo
  cloud: '#4f46e5',         // Violet-Indigo
  hosting: '#4f46e5',       // Violet-Indigo
  utilities: '#f9a825',     // Gold
  bills: '#f9a825',         // Gold
  general: '#607d8b',       // Slate
};

const CUSTOM_CATEGORY_PALETTE = [
  '#1e88e5',
  '#8e24aa',
  '#00897b',
  '#e91e63',
  '#fb8c00',
  '#3949ab',
  '#43a047',
  '#e53935',
  '#00acc1',
  '#f4511e',
];

export function getCategoryColor(category?: string | null): string {
  const key = (category || '').trim().toLowerCase();
  if (!key) return PASSWORD_CATEGORY_COLORS.general;
  if (PASSWORD_CATEGORY_COLORS[key]) return PASSWORD_CATEGORY_COLORS[key];

  // Deterministic hash for custom user-entered categories
  let hash = 0;
  for (let i = 0; i < key.length; i++) {
    hash = (hash * 31 + key.charCodeAt(i)) >>> 0;
  }
  return CUSTOM_CATEGORY_PALETTE[hash % CUSTOM_CATEGORY_PALETTE.length];
}
