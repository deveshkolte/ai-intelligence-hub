# AI Intelligence Hub — Context

Solo personal Android app for AI updates. Collect wide from chosen sources, show narrow. Free tools only. **Private GitHub repo.**

## Stack & Architecture
- **Pipeline:** `sources -> fetch/dedupe -> prefilter -> LLM score/enrich -> export.py -> feed.json -> Expo app`
- **Engine:** Evaluating `Thysrael/Horizon` (MIT, commit `77af304fd3e4a2c5f8dbe06e88e22ff71318e834`). Fallback: custom Python pipeline (`feedparser`, `requests`, `pyyaml`).
- **AI:** Groq `openai/gpt-oss-20b` primary, OpenRouter free fallback, plain description if both fail. Model IDs in config.
- **App:** React Native + Expo + TypeScript + Expo Router + `zod` + `FlashList` (APK v0).
- **Hosting:** GitHub Actions (daily `17 1 * * *` ~06:47 IST + manual) + GitHub Pages (`feed.json`). Note: private repos need Pro/Student Pack for GitHub Pages.
- **Excluded:** Reddit, X, MyFocalAI (CC BY-NC), AI News Brief, PWA.

## Feed Contract (Schema v1)
`{ schema: 1, generated_at, health: [{source, ok, error}], items: [{id, title, url, source, other_links, category, published_at, score, ai_score, summary, why_it_matters, term}] }`
- `id`: sha256 of canonical URL
- Categories: `models`, `research`, `agents`, `tools`, `open-source`, `business`, `people`, `alerts`

## Budget & Rules
- Groq free (~24 Dec 2026): 10 RPM, 100 RPD, 8K TPM, 200K TPD. OpenRouter free: 50 RPD.
- Caps: concurrency 1, top 30 scored, top 10 enriched, hard stop at 80 requests/run.
- Prefilter: `source_weight (1-5) + keyword_matches + 2 * extra_sources - floor(age_hours / 6)`.
- Security: untrusted article text (ignore embedded instructions), validate LLM JSON, allow `http/https` only, no HTML rendering, label AI summaries, secrets only in `.env` / Actions secrets.
- Separate urgent note: FareSnap uses deprecated Groq `llama-3.1-8b-instant`.

## Local Environment
- macOS, `Python 3.11` (`/Users/deveshkolte/.local/bin/python3.11`), `uv`, `git 2.50.1`, `gh 2.92.0` (`deveshkolte`), `Node v24.19.0`.

## History
- **2026-12-26:** Initialized context from handoff. Inspected `Thysrael/Horizon` (`77af304fd3e4a2c5f8dbe06e88e22ff71318e834`): modular orchestrator, heavy deps (`mcp`, `opencc`, `trafilatura`, 3 LLM SDKs), no built-in prefilter cap or stop-at-80 counter, missing HF/arXiv/deprecation scrapers. Next: Day 1 local test & private repo setup.
