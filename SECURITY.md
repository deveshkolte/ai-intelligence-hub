# Security Policy

## Reporting a Vulnerability
If you find a security issue (e.g., prompt-injection bypass, unsafe URL rendering, leaked credential, or workflow permission issue), please open a private security advisory on GitHub or contact the repository maintainer directly. Do **not** paste live API keys, tokens, or cookies in public issues.

## Security Design
- **Untrusted feed content:** Titles and snippets are treated strictly as untrusted data with explicit prompt-injection guards in `pipeline/summarize.py`.
- **Safe links only:** Both Python export (`pipeline/url_utils.py`) and the Expo app (`app/lib/schema.ts`) allow only `http://` and `https://` URLs. Raw feed HTML is stripped before export and never rendered.
- **No secrets in the mobile app:** `GROQ_API_KEY`, `OPENROUTER_API_KEY`, and optional `X_AUTH_TOKEN` live strictly in GitHub Actions Secrets or local `.env`. The APK only reads the static public `feed.json`.
- **Pinned CI workflow:** GitHub Actions are pinned to full commit SHAs with minimal concurrency and permissions.
