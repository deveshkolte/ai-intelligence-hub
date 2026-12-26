# AI Intelligence Hub — Context

Solo personal Android app for AI updates. Collect wide from chosen sources, show narrow. Free tools only. **Private GitHub repo.**

## Stack & Architecture
- **Pipeline:** `sources -> fetch/dedupe -> prefilter -> LLM score/enrich -> export.py -> feed.json -> Expo app`
- **Engine:** Custom Python pipeline (`feedparser`, `requests`, `pyyaml`) after Day 1 Horizon test failed budget/lean criteria.
- **AI:** Groq `openai/gpt-oss-20b` primary, OpenRouter free fallback, plain description if both fail. Model IDs in `pipeline/config.yaml`.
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
- **2026-12-26:** Initialized private repo (`deveshkolte/ai-intelligence-hub`). Verified 8 candidate feed URLs (all HTTP 200).
- **2026-12-26 (Day 1):** Tested `Thysrael/Horizon` (`77af304fd3e4a2c5f8dbe06e88e22ff71318e834`) with 5 RSS + HN top 5 + Groq `openai/gpt-oss-20b` (`concurrency: 1`, `throttle_sec: 7`). Result: 5/5 analyzed, 0 failed, 36.3s, **5,701 tokens** (4,258 in / 1,443 out, ~1,140 tok/item), 0/5 selected at threshold 7.0, markdown-only CLI output. **Verdict: FAIL** — no prefilter cap, no stop-at-80 counter, heavy unused deps, missing HF/arXiv/deprecation scrapers. Pivoted to custom pipeline.
- **2026-12-26 (Pipeline v0):** Built `pipeline/` (`config.yaml`, `sources.yaml`, `url_utils.py`, `collect.py`, `process.py`, `summarize.py`, `export.py`, `run.py`) with 14 total deps (`uv` + Python 3.11) and 12/12 passing pytest tests. Live `--dry-run`: **8/8 sources ok**, 135 raw -> 135 unique -> 120 retained (`data/feed.json`, Schema v1).
- **2026-12-26 (Day 2 & 3 complete):** Verified 13 new URLs HTTP 200 (rejected `blogs.microsoft.com/ai/feed/` `410`, `www.anthropic.com/rss.xml` `404`). Added `hf_trending_models`, `arxiv` (3s delay), GitHub releases, NVIDIA/Meta/builder blogs, 2 YouTube feeds, HN `min_points: 30`. Capped age penalty at 8 and added `select_diverse_candidates` (per-source cap 5). Expanded tests to **16/16 passing**. Live 21-source dry-run: **21/21 ok**, 160 raw -> 159 unique -> 132 retained in 22s (diverse top 10). Capped live Groq test: **4/6 reqs, 3/3 scored, 1/1 enriched** with `[AI summary — headline only]` label. Added `.github/workflows/update-feed.yml` (test -> restore `data` branch -> run -> persist `data` branch -> Pages deploy, cron `17 1 * * *` + manual).
- **Next (Days 4-5):** Build Expo + TypeScript + Expo Router Android app (`zod`, `FlashList`, offline cache, Brief/All/Alerts/Saved/Detail/Health screens, APK v0). Note: add `GROQ_API_KEY` & `OPENROUTER_API_KEY` to GitHub repo secrets before triggering Actions.
