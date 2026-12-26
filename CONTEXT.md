# AI Intelligence Hub — Context

Solo personal Android app for AI updates. Collect wide from chosen sources, show narrow. Free tools only. **Public GitHub repo** (required for free GitHub Pages).

## Stack & Architecture
- **Pipeline:** `sources -> fetch/dedupe -> prefilter -> LLM score/enrich -> export.py -> feed.json -> Expo app`
- **Engine:** Custom Python pipeline (`feedparser`, `requests`, `pyyaml`) after Day 1 Horizon test failed budget/lean criteria.
- **AI:** Groq `openai/gpt-oss-20b` primary, OpenRouter free fallback, plain description if both fail. Model IDs in `pipeline/config.yaml`.
- **App:** React Native + Expo + TypeScript + Expo Router + `zod` + `FlashList` (APK v0).
- **Hosting:** GitHub Actions (daily `17 1 * * *` ~06:47 IST + manual) + GitHub Pages (`https://deveshkolte.github.io/ai-intelligence-hub/feed.json`). Note: flipping repo back to private disables free Pages immediately.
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

## Local Environment
- macOS, `Python 3.11` (`/Users/deveshkolte/.local/bin/python3.11`), `uv`, `git 2.50.1`, `gh 2.92.0` (`deveshkolte`), `Node v24.19.0`.

## History
- **2026-12-26:** Initialized private repo (`deveshkolte/ai-intelligence-hub`). Verified 8 candidate feed URLs (all HTTP 200).
- **2026-12-26 (Day 1):** Tested `Thysrael/Horizon` (`77af304fd3e4a2c5f8dbe06e88e22ff71318e834`) with 5 RSS + HN top 5 + Groq `openai/gpt-oss-20b` (`concurrency: 1`, `throttle_sec: 7`). Result: 5/5 analyzed, 0 failed, 36.3s, **5,701 tokens** (4,258 in / 1,443 out, ~1,140 tok/item), 0/5 selected at threshold 7.0, markdown-only CLI output. **Verdict: FAIL** — no prefilter cap, no stop-at-80 counter, heavy unused deps, missing HF/arXiv/deprecation scrapers. Pivoted to custom pipeline.
- **2026-12-26 (Pipeline v0):** Built `pipeline/` (`config.yaml`, `sources.yaml`, `url_utils.py`, `collect.py`, `process.py`, `summarize.py`, `export.py`, `run.py`) with 14 total deps (`uv` + Python 3.11) and 12/12 passing pytest tests. Live `--dry-run`: **8/8 sources ok**, 135 raw -> 135 unique -> 120 retained (`data/feed.json`, Schema v1).
- **2026-12-26 (Day 2 & 3 complete):** Verified 13 new URLs HTTP 200 (rejected `blogs.microsoft.com/ai/feed/` `410`, `www.anthropic.com/rss.xml` `404`). Added `hf_trending_models`, `arxiv` (3s delay), GitHub releases, NVIDIA/Meta/builder blogs, 2 YouTube feeds, HN `min_points: 30`. Capped age penalty at 8 and added `select_diverse_candidates` (per-source cap 5). Expanded tests to **16/16 passing**. Live 21-source dry-run: **21/21 ok**, 160 raw -> 159 unique -> 132 retained in 22s (diverse top 10). Capped live Groq test: **4/6 reqs, 3/3 scored, 1/1 enriched** with `[AI summary — headline only]` label. Added `.github/workflows/update-feed.yml` (test -> restore `data` branch -> run -> persist `data` branch -> Pages deploy, cron `17 1 * * *` + manual).
- **2026-12-26 (Days 4-5 app built):** Scaffolded Expo SDK 58 + TypeScript + Expo Router app in `app/` with `zod`, `@shopify/flash-list`, `@react-native-async-storage/async-storage`. Built 6 screens (`Brief`, `All`, `Alerts`, `Saved`, `Detail`, `Source Health`), offline cache, search, category chips, pull-to-refresh, bookmarks, read state, safe `http/https` link gate, loading/empty/offline/error states, and `app/eas.json` APK profile. Fixed React 19 `.props` TS error in template `Themed.tsx`; `npx tsc --noEmit` exits `0`. `eas whoami` verified (`devesh.kolte`).
- **2026-12-26 (Live deployment GREEN):** Actions run `51952169681` succeeded across all steps (test -> run -> `data` branch -> GitHub Pages). Live feed verified at `https://deveshkolte.github.io/ai-intelligence-hub/feed.json` (`HTTP 200`, `73 KB`, Schema v1, **21/21 sources OK, 132 items, 30 scored, 9 enriched**). Run Expo Go via `cd app && npx expo start`.
- **Day 6-20 tuning note:** Scoring prompt rated Simon Willison's `"Pelican brass band Christmas carols"` at `9.0` — tighten scoring rubric to explicitly downscore non-AI / off-topic posts even from high-weight authors.
- **Security action for user:** Rotate both Groq and OpenRouter keys after verifying the workflow run (they were pasted in chat).
