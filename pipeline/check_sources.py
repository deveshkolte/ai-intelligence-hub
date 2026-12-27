"""Verify candidate source URLs for HTTP status, item count, freshness, and overlap."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from typing import Any

import feedparser
import requests

from .collect import parse_timestamp
from .url_utils import canonicalize_url, is_safe_http_url

CANDIDATES = [
    ("anthropic-news", "rss", "https://raw.githubusercontent.com/alan-turing-institute/ai-rss-feeds/main/feeds/anthropic-news.xml"),
    ("mistral-news", "rss", "https://raw.githubusercontent.com/alan-turing-institute/ai-rss-feeds/main/feeds/mistral-news.xml"),
    ("claude-news", "rss", "https://raw.githubusercontent.com/alan-turing-institute/ai-rss-feeds/main/feeds/claude-news.xml"),
    ("tldr-ai", "rss", "https://raw.githubusercontent.com/alan-turing-institute/ai-rss-feeds/main/feeds/tldr-ai.xml"),
    ("follow-builders-x", "json", "https://raw.githubusercontent.com/zarazhangrui/follow-builders/main/feed-x.json"),
    ("follow-builders-blogs", "json", "https://raw.githubusercontent.com/zarazhangrui/follow-builders/main/feed-blogs.json"),
    ("ai-news-radar", "json", "https://raw.githubusercontent.com/LearnPrompt/ai-news-radar/main/data/latest-24h.json"),
]


def _load_existing_urls(feed_url: str) -> set[str]:
    try:
        r = requests.get(feed_url, timeout=15)
        r.raise_for_status()
        urls: set[str] = set()
        for it in r.json().get("items", []):
            u = it.get("url", "")
            if is_safe_http_url(u):
                urls.add(canonicalize_url(u))
        return urls
    except Exception:
        return set()


def _extract_json_items(data: Any) -> tuple[list[str], list[str]]:
    urls: list[str] = []
    dates: list[str] = []
    rows = data if isinstance(data, list) else data.get("items") or data.get("stories") or data.get("posts") or data.get("x") or data.get("blogs") or []
    if isinstance(rows, dict):
        flat = []
        for v in rows.values():
            if isinstance(v, list):
                flat.extend(v)
        rows = flat
    for row in rows:
        if not isinstance(row, dict):
            continue
        u = row.get("url") or row.get("link") or row.get("tweet_url") or ""
        if isinstance(u, str) and is_safe_http_url(u):
            urls.append(u)
        ts = row.get("published_at") or row.get("publishedAt") or row.get("date") or row.get("created_at") or row.get("timestamp")
        if ts:
            dates.append(parse_timestamp(ts))
    return urls, dates


def main() -> int:
    existing = _load_existing_urls("https://deveshkolte.github.io/ai-intelligence-hub/feed.json")
    print(f"Existing live feed URLs: {len(existing)}")
    for name, kind, url in CANDIDATES:
        try:
            r = requests.get(url, timeout=15)
            status = r.status_code
            if status != 200:
                print(f"{name:24s} | HTTP {status} | {url}")
                continue
            if kind == "rss":
                parsed = feedparser.parse(r.content)
                urls = [e.get("link", "") for e in parsed.entries if is_safe_http_url(e.get("link", ""))]
                dates = [
                    parse_timestamp(e.get("published_parsed") or e.get("updated_parsed") or e.get("published") or e.get("updated"))
                    for e in parsed.entries
                ]
            else:
                data = r.json()
                urls, dates = _extract_json_items(data)
            overlap = sum(1 for u in urls if canonicalize_url(u) in existing)
            newest = max(dates) if dates else "unknown"
            print(f"{name:24s} | HTTP {status} | items={len(urls):>3} | newest={newest[:10]} | overlap={overlap}")
        except Exception as exc:
            print(f"{name:24s} | ERROR: {str(exc)[:80]}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
