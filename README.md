# AI Intelligence Hub

[![Update AI Intelligence Feed](https://github.com/deveshkolte/ai-intelligence-hub/actions/workflows/update-feed.yml/badge.svg)](https://github.com/deveshkolte/ai-intelligence-hub/actions/workflows/update-feed.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Tests](https://img.shields.io/badge/tests-71%20pytest%20%7C%206%20node-brightgreen.svg)](tests/)
[![Feed](https://img.shields.io/badge/feed.json-Schema%20v1-D304C7.svg)](https://deveshkolte.github.io/ai-intelligence-hub/feed.json)
[![Release](https://img.shields.io/github/v/release/deveshkolte/ai-intelligence-hub?color=7638FB)](https://github.com/deveshkolte/ai-intelligence-hub/releases/tag/v0.1.0)

A free, zero-server **AI news aggregator, LLM triage pipeline, and Expo Android reader app**. Collects from **103 zero-auth sources** (official AI labs including OpenAI/DeepMind/Anthropic/Apple ML/Microsoft Research/BAIR/Epoch AI, daily tech news, GitHub Releases, arXiv, Hugging Face, Hacker News, Lobsters, Bluesky, 12 AI YouTube channels + 5 CDN-backed podcasts, 7 live AI status feeds, and structured deprecation tables), deduplicates across 4 layers, batch-scores under per-provider free-tier daily budgets (**Groq `80/day` + OpenRouter `40/day`**), and publishes a static Schema v1 `feed.json` on GitHub Pages.

> **No server. No database. No login. No paid APIs.**

## Screenshots (`v0.1.0` Android APK)

| Today (7-Story Brief) | Discover (625 Stories) | Alerts (Official Shutdowns) | Library (Learned Terms) |
|---|---|---|---|
| [<img src="docs/screenshots/today.png" alt="AI Intelligence Hub Today screen showing poster header, 7-story daily brief, progress bar, and YouTube video card" width="210">](docs/screenshots/today.png) | [<img src="docs/screenshots/discover.png" alt="Discover screen with search, Latest/Top sort, freshness filters, and category tabs" width="210">](docs/screenshots/discover.png) | [<img src="docs/screenshots/alerts.png" alt="Alerts screen showing official OpenAI model deprecation dates and replacements" width="210">](docs/screenshots/alerts.png) | [<img src="docs/screenshots/library.png" alt="Library Terms tab showing learned AI concepts extracted from daily stories" width="210">](docs/screenshots/library.png) |

## When to Use This Repo
- You want a **\$0/month, zero-server** AI news aggregator (only **3** core Python deps — runs on GitHub Actions + Pages, no Docker/Postgres/Redis).
- You need **strict free-tier LLM budget protection** (batch scoring 5 items/req, per-provider daily caps `Groq 80 + OpenRouter 40`, automatic fallback, noise score caps).
- You want a **shipped Expo SDK 58 Android APK** backed by a static Schema v1 `feed.json`, offline cache, swipe gestures, and free `expo-updates` OTA updates.
- You want **official API deprecation & outage tracking** (Groq, OpenAI, Anthropic tables + 7 live status feeds) separated from general AI news.

## Why This vs. Alternatives

| Feature | AI Intelligence Hub | Heavy Multi-Platform Aggregators | Paid AI News Apps |
|---|---|---|---|
| Runtime deps | **3** (`feedparser`, `requests`, `pyyaml`) | 50–60+ (MCP, Playwright, multiple SDKs) | Closed SaaS |
| Hosting cost | **\$0** (GitHub Actions + Pages) | Server/Docker or heavy CI | Subscription |
| Free-tier LLM budget cap | **Per-provider (`Groq 80 + OpenRouter 40`) + batch scoring** | Often uncapped / 1 call per item | Opaque |
| Mobile reader | **Included** (Expo SDK 58 + Zod + FlashList + offline) | Usually Markdown only | Proprietary |
| Deprecation table parsing | **Structured** (Groq, OpenAI, Anthropic) | Usually none | Rarely |

## Live Feed

- **JSON Feed (Schema v1):** `https://deveshkolte.github.io/ai-intelligence-hub/feed.json`
- **Schedule:** Twice daily via GitHub Actions (`37 21 * * *` and `17 1 * * *` UTC, second run skipped if feed `< 12h` old) + manual dispatch.

## Architecture

```text
103 Zero-Auth Sources (Labs, News, Engineering, YouTube, Podcasts, Releases, arXiv, HF, HN, Status, Deprecations)
        │
        ▼
  pipeline/collect.py     (timeouts, retries, Bluesky title synthesis, YouTube Shorts filter,
        │                  header-aware deprecation parser, keyword/exclude filters, STALE tracking)
        ▼
  pipeline/process.py     (4-layer dedupe: canonical URL SHA-256, arXiv ID, SequenceMatcher,
        │                  token-Jaccard similarity; 30-day state cache; final rank score)
        ▼
  pipeline/summarize.py   (batch scoring 5 items/req, JSON mode, Groq -> OpenRouter fallback,
        │                  per-provider daily caps 80+40, prompt-injection defense, headline cap 6.0)
        ▼
  pipeline/export.py      (atomic Schema v1 feed.json, mass-failure guard keeps previous feed)
        │
        ▼
  GitHub Actions ──► data branch (state.json + feed.json) ──► GitHub Pages
        │
        ▼
  Expo SDK 58 Android App (TypeScript, Expo Router, Zod v4, FlashList, AsyncStorage offline cache)
```

## Key Features

### Pipeline (`pipeline/`)
- **Minimal core dependencies:** Only `feedparser`, `requests`, and `pyyaml` (pinned in `requirements.txt`). Optional extra: `.[x]` (`Altimis/Scweet` for direct X scraping with a burner `X_AUTH_TOKEN`).
- **Primary-source coverage:** OpenAI, Google DeepMind, Google Research, Google Cloud AI, Microsoft Research, NVIDIA, Anthropic, Mistral, Apple ML Research, BAIR, AllenAI, Mila, Epoch AI, plus active GitHub Releases (`openai-python`, `anthropic-sdk-python`/`typescript`, `google-genai`, `mistralai/client-python`, `mistral-common`, `vllm`, `sglang`, `ollama`, `llama.cpp`, `flash-attention`, `langchain`, `langgraph`, `qwen-code`).
- **Research & community:** arXiv (`cs.AI`, `cs.CL`, `cs.LG` with `3s` delay), Hugging Face Daily Papers & Trending Models, Hacker News (`min_points: 30`), Lobsters (`ai`, `ml`), Bluesky native RSS, LangChain Forum (keyword + exclusion filtered), Latent Space, The Decoder, 12 AI YouTube channels + 5 CDN-backed podcasts, and `follow-builders` X digest.
- **Structured deprecation & outage alerts:** Header-aware HTML table parser for **Groq**, **OpenAI**, and **Anthropic** deprecation tables + **7 live status feeds** (OpenAI, Claude/Anthropic, OpenRouter, SpaceXAI/Grok, Fireworks AI, DeepSeek, GitHub). Alerts are locked strictly to official sources (zero random news pollution).
- **Per-provider free-tier LLM budget:** Batch scores `5` items per request (`~16 reqs/run`). Tracks `groq` (`80/day`) and `openrouter` (`40/day`) separately in `state.json` — automatically switching to OpenRouter `liquid/lfm-3-1.7b:free` when Groq hits its cap.
- **Security & reliability:** Untrusted article text prompt guard, strict JSON validation (`response_format: json_object` with HTTP 400 fallback), `http/https`-only URL enforcement, HTML stripped before export, SHA-pinned GitHub Actions, and automated test gates (**71 Python + 6 TypeScript unit tests**).

### Android App (`app/`)
- **Poster-editorial OLED dark UI:** High-contrast `#000000` canvas, `#FCFCFC` ink, flat `#D304C7` fuchsia / `#7638FB` violet / `#B588FE` lilac accents, square geometry, crisp `Ionicons`, haptics, skeleton loading.
- **6 screens:**
  - **Today:** Hard-edged 50/50 split poster header + **7-story daily finish line** (source-authority + thumbs-up/down ranking), progress bar & reading streak, swipe right/left to Save/Read, interactive Tap-to-Reveal **Daily Concept** quiz, and footer link to Discover.
  - **Discover:** Full search, **`LATEST` / `TOP`** sort toggle, **`24H` / `7D` / `30D` / `ALL`** freshness filters, category underline tabs, source filter drawer, result count, and one-tap `RESET`.
  - **Alerts:** Official deprecations, shutdowns, and API outages (minor support-desk blips filtered out, live unread badge).
  - **Library:** 4-segment view — **`SAVED`** (offline bookmarks), **`DIGEST`** (top 5 weekly + Share Markdown), **`TERMS`** (learned AI glossary), **`STATS`** (streak, all-time read, learned count, liked/downranked weights, optional `07:00` morning reminder).
  - **Detail:** Specimen headline stage, in-app browser CTA (`expo-web-browser`), `ASK AI` study prompt share (no API key in app), AI summary + raw source excerpt, `WHY IT MATTERS`, `KEY TERM` (`MARK LEARNED`), `SPECIFICATIONS & PROVENANCE` table, and cross-source links.
  - **Source Health:** Live `OK` / `STALE` / `FAIL` counts, item counts, newest timestamp, and exact error diagnostics.
- **Offline, safe & OTA-updatable:** Cache-busted fetch with `3`-minute & foreground auto-refresh (in-flight guarded), `AsyncStorage` offline cache, `36h` stale-feed warning, Hermes-safe `http/https` link gate, strict Zod v4 schema validation, and free **EAS Update (`expo-updates`)** with a launch restart banner and manual `CHECK` button in `LIBRARY → STATS`.

## Quick Start

### Run the Pipeline Locally
```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install --no-deps -e .

pytest                             # 71 passing unit tests
python -m pipeline.run --dry-run   # fetch + dedupe + rank without LLM calls
```

Optional `.env` (gitignored):
```text
GROQ_API_KEY=...
OPENROUTER_API_KEY=...
X_AUTH_TOKEN=...   # optional, burner X account only for Altimis/Scweet
```

### Run the Android App (Expo Go)
```bash
cd app
npm install
npx expo start
```

### Install Android APK (Latest Release)
Download `ai-intelligence-hub-v0.1.0.apk` from [GitHub Releases (`v0.1.0`)](https://github.com/deveshkolte/ai-intelligence-hub/releases/tag/v0.1.0) (SHA-256 verified, zero API keys bundled).

### Build Standalone Android APK & Ship OTA Updates
```bash
cd app
npm test
eas build -p android --profile preview
eas update --branch preview --message "describe JS/UI change"
```

## Feed Contract (Schema v1)

```json
{
  "schema": 1,
  "generated_at": "ISO-8601 UTC",
  "health": [
    {
      "source": "OpenAI News",
      "ok": true,
      "error": null,
      "status": "OK",
      "item_count": 10,
      "newest_at": "ISO-8601 UTC"
    }
  ],
  "items": [
    {
      "id": "sha256-of-canonical-url",
      "title": "...",
      "url": "https://...",
      "source": "OpenAI News",
      "other_links": [],
      "category": "models",
      "published_at": "ISO-8601 UTC",
      "score": 5,
      "ai_score": 8.0,
      "summary": "[AI summary] ...",
      "why_it_matters": "...",
      "term": "KV cache: stores attention keys/values to speed decoding.",
      "snippet": "Plain text excerpt...",
      "source_weight": 5
    }
  ]
}
```

Allowed categories: `models`, `research`, `agents`, `tools`, `open-source`, `business`, `people`, `alerts`.

## Repository Layout

```text
pipeline/     Python aggregation, deduplication, LLM scoring, export, and eval tool
tests/        71 pytest unit tests covering parsing, dedupe, budgets, fallback, and schema
app/          Expo SDK 58 + TypeScript + Expo Router Android reader app
docs/         Screenshots from the shipped v0.1.0 Android APK
scripts/      Optional local MacBook runner for Altimis/Scweet
.github/      SHA-pinned Actions workflow (test -> data branch -> GitHub Pages)
llms.txt      Machine-readable summary for LLM discovery
CONTRIBUTING.md / SECURITY.md / LICENSE
```

## Known Limitations
- **No Reddit or cookie-free live X/Twitter scraping:** Optional extra `.[x]` supports `Altimis/Scweet` with a burner `X_AUTH_TOKEN` (disabled by default so public CI & `feed.json` stay green).
- **Single-user personal reader:** No login, multi-user accounts, or cloud sync server.
- **Public repo required for free Pages:** Flipping a fork private disables free GitHub Pages hosting.
- **Not a replacement for primary docs:** Always verify breaking API changes at the linked official deprecation page.

## FAQ

- **Does this require a paid server or database?** No. Everything runs on free GitHub Actions, GitHub Pages, Groq free tier, and OpenRouter free tier.
- **Does it scrape X/Twitter by default?** No. Default sources are 100% zero-auth (official feeds, APIs, Bluesky, `follow-builders`). Direct X scraping via `Altimis/Scweet` is strictly optional.
- **How are LLM API keys protected?** Stored exclusively in GitHub Actions secrets or local `.env` (gitignored) — never embedded in the mobile app bundle.

## License

[MIT](LICENSE) — © 2026 [Devesh Kolte](https://github.com/deveshkolte)
