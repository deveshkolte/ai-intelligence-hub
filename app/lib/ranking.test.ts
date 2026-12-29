import assert from 'node:assert/strict';
import test from 'node:test';
import {
  applyVoteToPrefs,
  DEFAULT_PREFS,
  getYouTubeThumbnailUrl,
  isEnglishTitle,
  isSafeHttpUrl,
  parseTermCard,
  pickTodayStories,
  pickWeeklyDigest,
  type RankableItem,
} from './ranking.ts';

const NOW = Date.parse('2026-12-29T06:00:00Z');

function mk(overrides: Partial<RankableItem> & { id: string }): RankableItem {
  return {
    title: `Story ${overrides.id}`,
    url: `https://example.com/${overrides.id}`,
    source: `Source ${overrides.id}`,
    category: 'models',
    published_at: '2026-12-29T04:00:00Z',
    score: 5,
    ai_score: 7.0,
    source_weight: 4,
    ...overrides,
  };
}

test('pickTodayStories excludes alerts, CJK, build tags, and downvotes', () => {
  const items: RankableItem[] = [
    mk({ id: 'a1', category: 'alerts', source: 'OpenAI Deprecations', ai_score: 9.0, source_weight: 5 }),
    mk({ id: 'cjk', title: '免费：做 SEO 有关键词挖掘', ai_score: 9.0 }),
    mk({ id: 'b1', title: 'llama.cpp Releases b13734', source: 'llama.cpp Releases', ai_score: 7.0 }),
    mk({ id: 'dv', ai_score: 9.0 }),
    mk({ id: 'ok1', ai_score: 8.0, source: 'OpenAI News', source_weight: 5 }),
    mk({ id: 'ok2', ai_score: 7.0, source: 'The Decoder', source_weight: 4 }),
  ];
  const prefs = { ...DEFAULT_PREFS, itemVotes: { dv: -1 as const } };
  const picked = pickTodayStories(items, prefs, 7, NOW);
  assert.deepEqual(
    picked.map((i) => i.id),
    ['ok1', 'ok2'],
  );
});

test('pickTodayStories enforces max 2 per source and max 1 release repo', () => {
  const items: RankableItem[] = [
    mk({ id: 's1', source: 'OpenAI News', ai_score: 9.0 }),
    mk({ id: 's2', source: 'OpenAI News', ai_score: 8.5 }),
    mk({ id: 's3', source: 'OpenAI News', ai_score: 8.0 }),
    mk({ id: 'r1', source: 'vLLM Releases', title: 'vLLM v0.36.0', ai_score: 7.0 }),
    mk({ id: 'r2', source: 'Ollama Releases', title: 'Ollama v0.12.0', ai_score: 6.5 }),
  ];
  const picked = pickTodayStories(items, DEFAULT_PREFS, 7, NOW);
  assert.equal(picked.filter((i) => i.source === 'OpenAI News').length, 2);
  assert.equal(picked.filter((i) => i.source.includes('Releases')).length, 1);
});

test('applyVoteToPrefs toggles and adjusts clamped weights', () => {
  const item = mk({ id: 'x', source: 'The Decoder', category: 'research' });
  const up = applyVoteToPrefs(DEFAULT_PREFS, item, 1);
  assert.equal(up.itemVotes.x, 1);
  assert.equal(up.sourceWeights['The Decoder'], 1);
  const down = applyVoteToPrefs(up, item, -1);
  assert.equal(down.itemVotes.x, -1);
  assert.equal(down.sourceWeights['The Decoder'], -1);
  const cleared = applyVoteToPrefs(down, item, -1);
  assert.equal(cleared.itemVotes.x, undefined);
  assert.equal(cleared.sourceWeights['The Decoder'], 0);
});

test('parseTermCard strips Term prefix, capitalizes prose heads, and rejects noise', () => {
  assert.deepEqual(
    parseTermCard('Term: KV cache: stores attention keys and values.'),
    { term: 'KV cache', definition: 'stores attention keys and values.' },
  );
  assert.deepEqual(
    parseTermCard('cryptanalysis: the systematic study of cryptographic systems.'),
    { term: 'Cryptanalysis', definition: 'the systematic study of cryptographic systems.' },
  );
  assert.deepEqual(
    parseTermCard('tts-1-hd: OpenAI text-to-speech model slated for retirement.'),
    { term: 'tts-1-hd', definition: 'OpenAI text-to-speech model slated for retirement.' },
  );
  assert.equal(parseTermCard('Hidden trigger without colon'), null);
  assert.equal(parseTermCard('keyword mining: extracting SEO search terms'), null);
});

test('pickWeeklyDigest picks max 1 per source within 7 days and excludes alerts', () => {
  const items: RankableItem[] = [
    mk({ id: 'old', published_at: '2026-12-10T00:00:00Z', ai_score: 10.0 }),
    mk({ id: 'al', category: 'alerts', ai_score: 9.0 }),
    mk({ id: 'a1', source: 'A', ai_score: 9.0 }),
    mk({ id: 'a2', source: 'A', ai_score: 8.5 }),
    mk({ id: 'b1', source: 'B', ai_score: 7.0 }),
  ];
  const digest = pickWeeklyDigest(items, DEFAULT_PREFS, 5, NOW);
  assert.deepEqual(
    digest.map((i) => i.id),
    ['a1', 'b1'],
  );
});

test('YouTube thumbnail and safe URL validators', () => {
  assert.equal(
    getYouTubeThumbnailUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ'),
    'https://i.ytimg.com/vi/dQw4w9WgXcQ/hqdefault.jpg',
  );
  assert.equal(getYouTubeThumbnailUrl('https://example.com/article'), null);
  assert.equal(isEnglishTitle('OpenAI launches reasoning API'), true);
  assert.equal(isEnglishTitle('日本語テスト投稿です'), false);
  assert.equal(isSafeHttpUrl('https://openai.com/news'), true);
  assert.equal(isSafeHttpUrl('javascript:alert(1)'), false);
});
