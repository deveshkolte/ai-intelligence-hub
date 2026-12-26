/**
 * Point EXPO_PUBLIC_FEED_URL at your deployed feed.json (GitHub Pages or static host).
 * Never put API keys in EXPO_PUBLIC_* variables.
 */
export const FEED_URL =
  process.env.EXPO_PUBLIC_FEED_URL ||
  'https://deveshkolte.github.io/ai-intelligence-hub/feed.json';

export const FETCH_TIMEOUT_MS = 15000;
