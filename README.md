# AI Intelligence Hub

Personal AI news aggregation pipeline and Android reader app. Collects wide from 21 verified sources, deduplicates and ranks deterministically without burning LLM tokens, scores/enriches only the top items under a hard request cap, and serves a static Schema v1 `feed.json` to an Expo + TypeScript app.

> **No backend server. No database. No login. Free tools only.**

## Architecture

```text
21 Verified Sources (RSS/Atom, GitHub Releases, HF APIs, arXiv, HN, Deprecation Page)
        │
        ▼
  pipeline/collect.py     (timeouts, retries/backoff, per-source health isolation)
        │
        ▼
  pipeline/process.py     (canonical URL dedupe, sha256 ID, capped age decay, 30-day cache)
        │
        ▼
  pipeline/summarize.py   (Groq primary → OpenRouter fallback → plain snippet; hard cap 80 req/run)
        │
        ▼
  pipeline/export.py      (atomic Schema v1 write, preserves previous feed on mass failure)
        │
        ▼
  GitHub Actions (daily 01:17 UTC) ──► data branch (state.json + feed.json)
        │
        ▼
  GitHub Pages (feed.json) ──► Expo Android App (zod validation, FlashList, offline cache)
```

## Features

### Pipeline (`pipeline/`)
- **21 live sources** verified HTTP 200: OpenAI News, Google DeepMind, Google Research, NVIDIA Dev Blog, Meta Engineering ML, Anthropic/Mistral/DeepSeek/Qwen GitHub releases, Simon Willison, Hugging Face Blog, Lilian Weng, Interconnects, Ahead of AI, 2 YouTube feeds, HF Daily Papers, HF Trending Models, arXiv (`cs.AI`/`cs.CL`/`cs.LG` with `3s` delay), Hacker News (`min_points: 30`), and Groq deprecation-page hash watch.
- **Strict LLM budget:** Concurrency `1`, `7s` throttle, top `30` scored with per-source diversity cap (`5`), top `10` enriched, hard stop at `80` requests/run (counting retries and fallback calls).
- **Security:** Prompt-injection instructions treating article text as untrusted data, strict JSON output validation, `http/https`-only URL enforcement, HTML stripped before storage, and `[AI summary]` / `[AI summary — headline only]` labeling.
- **Minimal footprint:** Only 3 runtime dependencies (`feedparser`, `requests`, `pyyaml`).

### Mobile App (`app/`)
- Built with **Expo (SDK 58)**, **TypeScript**, **Expo Router**, **Zod**, **FlashList**, and **AsyncStorage**.
- **6 screens:** `Brief` (top 10), `All` (search + category filters), `Alerts` (deprecations/pricing), `Saved` (bookmarks), `Detail`, and `Source Health`.
- Offline cache fallback, pull-to-refresh, read/unread state, bookmarks, loading/empty/offline/error states.
- Safe Hermes-compatible `http/https`-only URL validation before opening external links. Never renders feed HTML.

## Feed Contract (Schema v1)

```json
{
  "schema": 1,
  "generated_at": "ISO-8601 UTC",
  "health": [{ "source": "OpenAI News", "ok": true, "error": null }],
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
      "term": "..."
    }
  ]
}
```

Allowed categories: `models`, `research`, `agents`, `tools`, `open-source`, `business`, `people`, `alerts`.

## Local Development

### Pipeline
```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"

pytest                                 # 16 unit tests
python -m pipeline.run --dry-run       # fetch + rank without spending LLM quota
```

Copy `.env.example` to `.env` (gitignored) and set `GROQ_API_KEY` / `OPENROUTER_API_KEY` to run with LLM scoring locally.

### Android App (Expo Go)
```bash
cd app
npm install
npx expo start
```

Scan the QR code with Expo Go on Android, or build a standalone APK with `eas build -p android --profile preview`.

## Automation

`.github/workflows/update-feed.yml` runs daily at `17 1 * * *` (~6:47 AM IST) and on manual dispatch:
1. Runs `pytest`.
2. Restores `state.json` and `feed.json` from the `data` branch.
3. Runs the pipeline using `GROQ_API_KEY` and `OPENROUTER_API_KEY` from repository secrets.
4. Saves updated state to the `data` branch and publishes `feed.json` to GitHub Pages.

## License

MIT — personal open-source project by [Devesh Kolte](https://github.com/deveshkolte).
