<div align="center">

# AI Intelligence Hub

**A $0/month AI news aggregator: zero-auth sources → dedupe → free-tier LLM triage → static JSON feed → Expo Android reader.**

[![Update feed](https://github.com/deveshkolte/ai-intelligence-hub/actions/workflows/update-feed.yml/badge.svg)](https://github.com/deveshkolte/ai-intelligence-hub/actions/workflows/update-feed.yml)
[![CI](https://github.com/deveshkolte/ai-intelligence-hub/actions/workflows/ci.yml/badge.svg)](https://github.com/deveshkolte/ai-intelligence-hub/actions/workflows/ci.yml)
[![Tests](https://img.shields.io/badge/tests-73%20pytest%20%2B%206%20node-2ea44f)](tests/)
[![License](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

[**Live feed**](https://deveshkolte.github.io/ai-intelligence-hub/feed.json) · [Android APK v0.1.0](https://github.com/deveshkolte/ai-intelligence-hub/releases/tag/v0.1.0)

</div>

| Today | Discover | Alerts | Library |
| --- | --- | --- | --- |
| <img src="docs/screenshots/today.png" width="200" alt="Today tab: daily brief with video card"> | <img src="docs/screenshots/discover.png" width="200" alt="Discover tab: search, sort, filters, categories"> | <img src="docs/screenshots/alerts.png" width="200" alt="Alerts tab: official deprecations and outages"> | <img src="docs/screenshots/library.png" width="200" alt="Library tab: saved, digest, terms, stats"> |

## What this is

Two things in one repository:

1. **A serverless Python pipeline** that aggregates 100+ zero-auth AI sources (official labs, news, GitHub releases, arXiv, Hugging Face, Hacker News, Lobsters, Bluesky, YouTube, podcasts, status feeds, and deprecation tables), deduplicates them in four layers, scores new items with free-tier LLM APIs under hard daily budgets, and publishes a static Schema v1 `feed.json` to GitHub Pages.
2. **An Expo (SDK 58) Android reader** that consumes that feed: Today's 7-story brief, Discover with search and freshness filters, Alerts for official deprecations/outages, Library with offline saves, weekly digest, learned terms, and streak stats.

No server. No database. No login. No paid APIs. The scheduled workflow runs twice daily and the app reads a static JSON file.

## Architecture

```text
100+ zero-auth sources (RSS, Atom, JSON, HTML, GitHub releases, arXiv, HF, HN, status feeds)
        │
        ▼
pipeline/collect.py     fetch with timeouts + retries, parse source-specific formats, track health
        │
        ▼
pipeline/process.py     4-layer dedupe (canonical URL hash, arXiv ID, title similarity, token Jaccard)
        │               + 30-day state cache + ranking
        ▼
pipeline/summarize.py   batch LLM scoring, per-provider daily caps (Groq 80 + OpenRouter 40),
        │               JSON validation, fallback provider, prompt-injection guard
        ▼
pipeline/export.py      atomic feed.json export + mass-failure guard (keeps previous feed)
        │
        ▼
GitHub Actions (cron) → data branch → GitHub Pages feed.json
        │
        ▼
Expo Android app       Zod-validated feed, offline AsyncStorage cache, EAS OTA updates
```

## Live feed

- **Feed (Schema v1):** <https://deveshkolte.github.io/ai-intelligence-hub/feed.json>
- **Schedule:** `37 21 * * *` and `17 1 * * *` UTC (the second run is skipped when the feed is under 12 hours old), plus manual `workflow_dispatch`.
- **Feed contract:** `schema`, `generated_at`, `health[]` (per-source status, item count, newest timestamp, error), and `items[]` with `id`, `title`, `url`, `source`, `category`, `published_at`, `score`, `ai_score`, `summary`, `why_it_matters`, `term`, `snippet`, and `source_weight`. Allowed categories: `models`, `research`, `agents`, `tools`, `open-source`, `business`, `people`, `alerts`.

## Quick start

### Run the pipeline locally

```bash
python3.11 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
pip install --no-deps -e .

pytest                             # 73 unit tests
python -m pipeline.run --dry-run   # fetch + dedupe + rank without LLM calls
python -m pipeline.run             # full run (uses GROQ_API_KEY / OPENROUTER_API_KEY if present)
```

Optional `.env` (gitignored):

```text
GROQ_API_KEY=...
OPENROUTER_API_KEY=...
X_AUTH_TOKEN=...    # optional, burner account, only if you enable the X extra
```

### Run the Android app

```bash
cd app
npm install
npm test            # 6 node tests for ranking, voting, digest, validators
npx expo start      # scan with Expo Go, or run on an emulator
```

### Install the shipped APK

Download `ai-intelligence-hub-v0.1.0.apk` from the [v0.1.0 release](https://github.com/deveshkolte/ai-intelligence-hub/releases/tag/v0.1.0). No API keys are bundled in the app.

### Build and OTA updates

```bash
cd app
eas build -p android --profile preview
eas update --branch preview --message "describe the change"
```

## Pipeline design notes

- **Minimal dependencies:** runtime is only `feedparser`, `requests`, and `pyyaml`. The optional `.[x]` extra adds `Altimis/Scweet` for X, disabled by default.
- **Budget-bounded LLM use:** items are scored in batches of 5; Groq (`80/day`) and OpenRouter (`40/day`) caps are tracked separately in state, with automatic fallback.
- **Reliability:** mass-failure guard keeps the previous `feed.json` if collection or scoring collapses; per-source health is published in the feed; outbound URLs are restricted to `http/https`.
- **Security:** LLM prompt-injection guard around untrusted article text, strict JSON response validation with fallback, HTML stripped before export, SHA-pinned GitHub Actions. API keys live only in Actions secrets or a local `.env`.
- **App:** Expo SDK 58, TypeScript, Expo Router, Zod v4 schema validation, FlashList, AsyncStorage offline cache, swipe actions, haptics, and `expo-updates` OTA support.

## Repository layout

```text
pipeline/       Python collectors, dedupe/rank, LLM scoring, export, eval labels
tests/          73 pytest tests (parsing, dedupe, budgets, fallback, export, alerts, hygiene)
app/            Expo Android reader (6 screens, offline cache, OTA updater)
docs/           Screenshots from v0.1.0
scripts/        Optional local X runner
.github/        ci.yml and update-feed.yml
```

## Testing

```bash
pytest                 # 73 passed
cd app && npm test     # 6 passed
```

CI runs both test suites and TypeScript checking on every push; the scheduled workflow validates the feed before publishing.

## Status and limitations

- **Early-stage (v0.1.0).** The pipeline and app work end-to-end and the scheduled feed is live; expect rough edges.
- **Free-tier dependent.** Groq/OpenRouter free tiers can rate-limit or change terms; source lists and parsers will rot over time.
- **Single-user reader.** No accounts, sync, or server; saves and preferences live on-device.
- **No Reddit or default X scraping.** X is opt-in with a burner token; Reddit is not included.
- **Not a primary source.** Always confirm deprecations or API changes on the official linked page.
- **Pages hosting requires a public repo.**

## License

[MIT](LICENSE) © 2026 Devesh Kolte
