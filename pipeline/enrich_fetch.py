"""Optional JS-capable article text extraction using Crawl4AI / Crawlee.

Kept strictly optional via `pip install -e ".[scrape]"` so base CI stays
fast and dependency-light. Falls back cleanly to None when unavailable.
"""

from __future__ import annotations

import asyncio

from .url_utils import is_safe_http_url, strip_html

MAX_EXTRACTED_CHARS = 600


async def _fetch_with_crawl4ai(url: str, timeout_sec: int) -> str | None:
    try:
        from crawl4ai import AsyncWebCrawler  # type: ignore[import-not-found]
    except ImportError:
        return None
    try:
        async with AsyncWebCrawler() as crawler:
            result = await asyncio.wait_for(crawler.arun(url=url), timeout=timeout_sec)
            markdown = getattr(result, "markdown", None) or ""
            cleaned = strip_html(str(markdown))
            return cleaned[:MAX_EXTRACTED_CHARS] if cleaned else None
    except Exception:
        return None


def fetch_article_excerpt(url: str, *, timeout_sec: int = 20) -> str | None:
    """Return a clean plain-text excerpt (<=600 chars) if Crawl4AI is installed."""
    if not is_safe_http_url(url):
        return None
    try:
        return asyncio.run(_fetch_with_crawl4ai(url, timeout_sec))
    except RuntimeError:
        return None
