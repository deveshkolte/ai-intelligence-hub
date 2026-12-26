export const X = {
  bg: '#000000',
  surface: '#16181C',
  input: '#202327',
  border: '#2F3336',
  text: '#E7E9EA',
  textMuted: '#71767B',
  blue: '#1D9BF0',
  green: '#00BA7C',
  amber: '#FFD400',
  red: '#F4212E',
  pink: '#F91880',
} as const;

const AVATAR_COLORS = [
  '#1D9BF0',
  '#7856FF',
  '#00BA7C',
  '#FF7A00',
  '#F91880',
  '#00B8D9',
  '#6366F1',
  '#10B981',
];

export function sourceColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return AVATAR_COLORS[Math.abs(hash) % AVATAR_COLORS.length];
}

export function sourceInitials(name: string): string {
  const words = name
    .replace(/[^A-Za-z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return 'AI';
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[1][0]).toUpperCase();
}
