/**
 * Design tokens adapted from the about.instagram.com editorial type-specimen spec:
 * spare black stage, crisp white ink, quiet gray chrome, flat fuchsia/violet/lilac
 * poster fields, square geometry, zero shadows or glows.
 *
 * Uses system sans-serif to keep a single clean family without unlicensed fonts.
 */
export const DS = {
  canvas: '#000000',
  ink: '#FCFCFC',
  chrome: '#303030',
  mutedChrome: '#626262',
  quietChrome: '#949494',
  line: '#BBBBBB',
  fuchsia: '#D304C7',
  violet: '#7638FB',
  lilac: '#B588FE',
  blush: '#F4BAF1',
  // Kept strictly minimal for semantic status only
  surface: '#0A0A0A',
} as const;

const MARK_FIELDS = [
  { bg: DS.fuchsia, fg: DS.ink },
  { bg: DS.violet, fg: DS.ink },
  { bg: DS.lilac, fg: DS.canvas },
  { bg: DS.ink, fg: DS.canvas },
  { bg: DS.blush, fg: DS.canvas },
  { bg: DS.chrome, fg: DS.ink },
] as const;

export function sourceMarkStyle(name: string): { bg: string; fg: string } {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) | 0;
  }
  return MARK_FIELDS[Math.abs(hash) % MARK_FIELDS.length];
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
