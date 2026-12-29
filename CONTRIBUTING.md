# Contributing to AI Intelligence Hub

Thanks for helping keep this aggregator lean, honest, and free.

## Rules
1. **No paid APIs or mandatory servers.** Everything must run on GitHub Actions + GitHub Pages free tiers.
2. **Verify every feed URL first.** Before adding a source to `pipeline/sources.yaml`, probe the URL (e.g., `curl -I`) and confirm HTTP `200`, fresh timestamps, and low overlap.
3. **Never add heavy core dependencies.** Core `requirements.txt` stays minimal (`feedparser`, `requests`, `pyyaml`). Optional scrapers belong under `[project.optional-dependencies]` in `pyproject.toml`.
4. **Never commit secrets or cookies.** API keys belong strictly in `.env` (gitignored) or GitHub Actions Secrets.
5. **Feed schema rule.** Any new field emitted by `pipeline/export.py` must be added to `app/lib/schema.ts` as `.optional()` first so existing APK installs never break.

## Local Setup & Checks
```bash
python3.11 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
pip install --no-deps -e .
pytest -v
python -m pipeline.run --dry-run
```

For app changes:
```bash
cd app
npm install
npm test
npx tsc --noEmit
npx expo-doctor
```

## Pull Request Checklist
- Unit tests added for new parsing, filtering, or ranking behavior.
- `pytest` and `cd app && npm test` pass with zero failures.
- `npx tsc --noEmit` exits `0` (if touching `app/`).
- No secrets, `.env`, or unrelated template files staged.
