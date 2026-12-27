"""Source collectors with timeouts, retries/backoff, and per-source health."""

from __future__ import annotations

import hashlib
import os
import re
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from email.utils import parsedate_to_datetime
from typing import Any

import feedparser
import requests

from .url_utils import is_safe_http_url, strip_html

ALLOWED_CATEGORIES = frozenset(
    {
        "models",
        "research",
        "agents",
        "tools",
        "open-source",
        "business",
        "people",
        "alerts",
    }
)


@dataclass
class RawItem:
    title: str
    url: str
    source: str
    source_id: str
    category: str
    weight: int
    published_at: str
    snippet: str = ""
    other_links: list[str] = field(default_factory=list)


@dataclass
class SourceHealth:
    source: str
    ok: bool
    error: str | None = None
    status: str = "OK"
    item_count: int = 0
    newest_at: str | None = None

    def to_dict(self) -> dict[str, Any]:
        return {
            "source": self.source,
            "ok": self.ok,
            "error": self.error,
            "status": self.status,
            "item_count": self.item_count,
            "newest_at": self.newest_at,
        }


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def parse_timestamp(value: Any) -> str:
    """Parse common RSS/ISO/epoch timestamps into ISO-8601 UTC string."""
    if value is None or value == "":
        return _now_iso()
    if isinstance(value, (int, float)):
        return datetime.fromtimestamp(value, tz=timezone.utc).isoformat().replace("+00:00", "Z")
    if isinstance(value, time.struct_time):
        return (
            datetime(*value[:6], tzinfo=timezone.utc)
            .isoformat()
            .replace("+00:00", "Z")
        )
    raw = str(value).strip()
    if not raw:
        return _now_iso()
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except ValueError:
        pass
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).isoformat().replace("+00:00", "Z")
    except (ValueError, TypeError):
        return _now_iso()


def _http_get(
    session: requests.Session,
    url: str,
    *,
    timeout_sec: int,
    max_retries: int,
    backoff_sec: float,
    params: dict[str, Any] | None = None,
) -> requests.Response:
    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        try:
            resp = session.get(url, params=params, timeout=timeout_sec)
            resp.raise_for_status()
            return resp
        except requests.RequestException as exc:
            last_exc = exc
            if attempt < max_retries:
                time.sleep(backoff_sec * (2**attempt))
    raise RuntimeError(f"GET failed after {max_retries + 1} attempts: {last_exc}")


def _collect_rss(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    parsed = feedparser.parse(resp.content)
    max_items = int(src.get("max_items", 20))
    items: list[RawItem] = []
    for entry in parsed.entries:
        link = entry.get("link", "")
        if not is_safe_http_url(link):
            continue
        title = strip_html(entry.get("title", ""))
        if not title:
            continue
        snippet = strip_html(
            entry.get("summary") or entry.get("description") or ""
        )[:500]
        ts = parse_timestamp(
            entry.get("published_parsed")
            or entry.get("updated_parsed")
            or entry.get("published")
            or entry.get("updated")
        )
        items.append(
            RawItem(
                title=title,
                url=link,
                source=src["name"],
                source_id=src["id"],
                category=src["category"],
                weight=int(src.get("weight", 3)),
                published_at=ts,
                snippet=snippet,
            )
        )
    # Sort newest-first before slicing so oldest-first feeds still surface latest posts.
    items.sort(key=lambda it: it.published_at, reverse=True)
    return items[:max_items]


def _collect_hf_daily_papers(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    data = resp.json()
    max_items = int(src.get("max_items", 15))
    items: list[RawItem] = []
    for row in data[:max_items]:
        paper = row.get("paper") or {}
        paper_id = paper.get("id")
        title = strip_html(paper.get("title") or row.get("title") or "")
        if not paper_id or not title:
            continue
        url = f"https://huggingface.co/papers/{paper_id}"
        snippet = strip_html(paper.get("summary") or row.get("summary") or "")[:500]
        ts = parse_timestamp(row.get("publishedAt") or paper.get("publishedAt"))
        items.append(
            RawItem(
                title=title,
                url=url,
                source=src["name"],
                source_id=src["id"],
                category=src["category"],
                weight=int(src.get("weight", 4)),
                published_at=ts,
                snippet=snippet,
            )
        )
    return items


def _collect_hf_trending_models(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    limit = int(src.get("max_items", 10))
    resp = _http_get(
        session,
        src["url"],
        params={"sort": "trendingScore", "direction": "-1", "limit": limit},
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    data = resp.json()
    items: list[RawItem] = []
    for row in data[:limit]:
        model_id = row.get("id") or row.get("modelId")
        if not model_id:
            continue
        url = f"https://huggingface.co/{model_id}"
        downloads = row.get("downloads", 0)
        likes = row.get("likes", 0)
        pipeline_tag = row.get("pipeline_tag") or "model"
        ts = parse_timestamp(row.get("lastModified") or row.get("createdAt"))
        items.append(
            RawItem(
                title=f"Trending model: {model_id}",
                url=url,
                source=src["name"],
                source_id=src["id"],
                category=src["category"],
                weight=int(src.get("weight", 3)),
                published_at=ts,
                snippet=f"Task: {pipeline_tag}. Likes: {likes}, downloads: {downloads}.",
            )
        )
    return items


def _collect_arxiv(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    categories = src.get("categories") or ["cs.AI", "cs.CL", "cs.LG"]
    keywords = [k.lower() for k in (src.get("keywords") or [])]
    per_cat = int(src.get("per_category", 10))
    max_items = int(src.get("max_items", 15))
    delay_sec = float(src.get("delay_sec", 3.0))
    items: list[RawItem] = []
    seen_urls: set[str] = set()

    for idx, cat in enumerate(categories):
        if idx > 0 and delay_sec > 0:
            time.sleep(delay_sec)
        resp = _http_get(
            session,
            src["url"],
            params={
                "search_query": f"cat:{cat}",
                "sortBy": "submittedDate",
                "sortOrder": "descending",
                "max_results": per_cat,
            },
            timeout_sec=http_cfg["timeout_sec"],
            max_retries=http_cfg["max_retries"],
            backoff_sec=http_cfg["backoff_sec"],
        )
        parsed = feedparser.parse(resp.content)
        for entry in parsed.entries:
            link = entry.get("link", "")
            if not is_safe_http_url(link) or link in seen_urls:
                continue
            title = strip_html(entry.get("title", ""))
            summary = strip_html(entry.get("summary", ""))[:500]
            if not title:
                continue
            if keywords:
                haystack = f"{title} {summary}".lower()
                if not any(kw in haystack for kw in keywords):
                    continue
            seen_urls.add(link)
            ts = parse_timestamp(entry.get("published") or entry.get("updated"))
            items.append(
                RawItem(
                    title=title,
                    url=link,
                    source=src["name"],
                    source_id=src["id"],
                    category=src["category"],
                    weight=int(src.get("weight", 4)),
                    published_at=ts,
                    snippet=summary,
                )
            )
    return items[:max_items]


def _collect_hackernews(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    queries = src.get("queries") or ["LLM"]
    max_items = int(src.get("max_items", 20))
    min_points = int(src.get("min_points", 0))
    per_query = max(5, max_items // max(1, len(queries)))
    items: list[RawItem] = []
    seen_ids: set[str] = set()
    for query in queries:
        params: dict[str, Any] = {
            "query": query,
            "tags": "story",
            "hitsPerPage": per_query,
        }
        if min_points > 0:
            params["numericFilters"] = f"points>={min_points}"
        resp = _http_get(
            session,
            src["url"],
            params=params,
            timeout_sec=http_cfg["timeout_sec"],
            max_retries=http_cfg["max_retries"],
            backoff_sec=http_cfg["backoff_sec"],
        )
        hits = resp.json().get("hits", [])
        for hit in hits:
            oid = str(hit.get("objectID", ""))
            if not oid or oid in seen_ids:
                continue
            seen_ids.add(oid)
            hn_url = f"https://news.ycombinator.com/item?id={oid}"
            target_url = hit.get("url") or hn_url
            if not is_safe_http_url(target_url):
                continue
            title = strip_html(hit.get("title", ""))
            if not title:
                continue
            other = [hn_url] if target_url != hn_url else []
            ts = parse_timestamp(hit.get("created_at") or hit.get("created_at_i"))
            points = hit.get("points") or 0
            comments = hit.get("num_comments") or 0
            items.append(
                RawItem(
                    title=title,
                    url=target_url,
                    source=src["name"],
                    source_id=src["id"],
                    category=src["category"],
                    weight=int(src.get("weight", 3)),
                    published_at=ts,
                    snippet=f"HN points: {points}, comments: {comments}",
                    other_links=other,
                )
            )
    return items[:max_items]


_HTML_ROW_RE = re.compile(r"<tr[^>]*>(.*?)</tr>", re.IGNORECASE | re.DOTALL)
_HTML_CELL_RE = re.compile(r"<t[dh][^>]*>(.*?)</t[dh]>", re.IGNORECASE | re.DOTALL)
_DATE_TOKEN_RE = re.compile(
    r"\b(?:20\d{2}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+20\d{2}|\d{1,2}/\d{1,2}/20\d{2})\b",
    re.IGNORECASE,
)


def parse_deprecation_entries(raw_text: str) -> dict[str, dict[str, str]]:
    """Extract structured deprecation entries (model, date, replacement) from HTML or markdown tables."""
    entries: dict[str, dict[str, str]] = {}

    def _record(cells: list[str]) -> None:
        cleaned = [strip_html(c).strip() for c in cells if strip_html(c).strip()]
        if len(cleaned) < 2:
            return
        header_probe = " ".join(cleaned[:2]).lower()
        if any(tok in header_probe for tok in ("model id", "deprecated model", "shutdown date", "deprecation date")) and not _DATE_TOKEN_RE.search(" ".join(cleaned)):
            return
        joined = " | ".join(cleaned)
        date_match = _DATE_TOKEN_RE.search(joined)
        if not date_match:
            return
        model = cleaned[0][:100]
        if len(model) < 3 or model.lower() in {"model", "date", "status"}:
            return
        date_str = date_match.group(0)
        replacement = ""
        for cell in cleaned[1:]:
            if cell != date_str and len(cell) <= 120:
                replacement = cell
        entries[model.lower()] = {
            "model": model,
            "date": date_str,
            "replacement": replacement or "unspecified",
        }

    # Parse HTML table rows first
    for row_html in _HTML_ROW_RE.findall(raw_text):
        cells = _HTML_CELL_RE.findall(row_html)
        if cells:
            _record(cells)

    # Also parse markdown table rows (e.g., ai.google.dev/gemini-api/docs/deprecations)
    if not entries:
        for line in raw_text.splitlines():
            s = line.strip()
            if s.startswith("|") and s.endswith("|") and "---" not in s:
                parts = [p.strip() for p in s.strip("|").split("|")]
                _record(parts)

    return entries


def _collect_deprecation_page(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
    prev_entries_by_src: dict[str, dict[str, dict[str, str]]],
) -> tuple[list[RawItem], dict[str, dict[str, str]]]:
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    current = parse_deprecation_entries(resp.text)
    previous = prev_entries_by_src.get(src["id"]) or {}
    items: list[RawItem] = []

    # Only alert on specific new or changed structured entries after baseline capture.
    if previous:
        for key, entry in current.items():
            old = previous.get(key)
            if old == entry:
                continue
            status = "new" if old is None else "updated"
            title = f"{src['name']}: {entry['model']} ({status}, {entry['date']})"
            snippet = f"Model: {entry['model']}. Date: {entry['date']}. Replacement: {entry['replacement']}."
            entry_url = f"{src['url']}#{hashlib.sha256(key.encode('utf-8')).hexdigest()[:10]}"
            items.append(
                RawItem(
                    title=title,
                    url=entry_url,
                    source=src["name"],
                    source_id=src["id"],
                    category="alerts",
                    weight=int(src.get("weight", 5)),
                    published_at=_now_iso(),
                    snippet=snippet[:280],
                )
            )
    merged_state = current if current else previous
    return items, merged_state


def _extract_auth_token(src: dict[str, Any]) -> str:
    token_env = src.get("token_env", "X_AUTH_TOKEN")
    direct = os.getenv(token_env, "").strip()
    if direct:
        return direct
    cookie_env = src.get("cookie_env", "X_COOKIES")
    cookies = os.getenv(cookie_env, "").strip()
    if not cookies:
        return ""
    match = re.search(r"auth_token=([^;\s]+)", cookies)
    return match.group(1) if match else cookies


def _collect_x_scweet(src: dict[str, Any]) -> list[RawItem]:
    """Fetch recent posts from curated AI accounts via Altimis/Scweet (v5.9.0+).

    Requires a burner X account auth_token in X_AUTH_TOKEN (or X_COOKIES containing
    "auth_token=..."). Never stores credentials in repo or state.
    """
    auth_token = _extract_auth_token(src)
    if not auth_token:
        raise RuntimeError(
            "X_AUTH_TOKEN / X_COOKIES secret not set — add burner X auth_token to enable Scweet"
        )

    try:
        from Scweet import Scweet  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "Scweet not installed — install optional extra with `pip install -e '.[x]'`"
        ) from exc

    handles: list[str] = [str(h).lstrip("@").strip() for h in (src.get("handles") or []) if str(h).strip()]
    max_items = int(src.get("max_items", 60))
    category = src.get("category", "people")
    weight = int(src.get("weight", 5))
    name = src.get("name", "X (AI Voices)")
    source_id = src.get("id", "x-ai-voices")

    scweet = Scweet(auth_token=auth_token)
    rows = scweet.get_profile_tweets(handles, limit=max_items, max_empty_pages=1) or []
    collected: list[RawItem] = []
    seen_ids: set[str] = set()

    for row in rows:
        if not isinstance(row, dict):
            continue
        tid = str(row.get("tweet_id") or "").strip()
        if not tid or tid in seen_ids:
            continue
        seen_ids.add(tid)
        user = row.get("user") or {}
        handle = str(user.get("screen_name") or "").lstrip("@").strip() or "x"
        text = strip_html(str(row.get("text") or "")).strip()
        if not text:
            continue
        url = str(row.get("tweet_url") or f"https://x.com/{handle}/status/{tid}")
        if not is_safe_http_url(url):
            continue
        title = f"@{handle}: {text[:110]}{'…' if len(text) > 110 else ''}"
        ts = parse_timestamp(row.get("timestamp"))
        collected.append(
            RawItem(
                title=title,
                url=url,
                source=name,
                source_id=source_id,
                category=category,
                weight=weight,
                published_at=ts,
                snippet=text[:500],
            )
        )
    return collected


def _collect_follow_builders_x(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    """Read zarazhangrui/follow-builders feed-x.json safely.

    Rules:
    - Emit x.com links only.
    - Dedupe by post ID.
    - Never publish raw tweet text.
    - Drop entries older than max_age_hours (default 48h).
    """
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    data = resp.json()
    max_age_hours = float(src.get("max_age_hours", 48.0))
    max_items = int(src.get("max_items", 20))
    now_ts = datetime.now(timezone.utc)
    seen_post_ids: set[str] = set()
    items: list[RawItem] = []

    for author in data.get("x", []):
        if not isinstance(author, dict):
            continue
        handle = str(author.get("handle") or "").lstrip("@").strip()
        display_name = str(author.get("name") or handle).strip()
        if not handle:
            continue
        for tw in author.get("tweets", []):
            if not isinstance(tw, dict):
                continue
            tid = str(tw.get("id") or "").strip()
            if not tid or not tid.isdigit() or tid in seen_post_ids:
                continue
            created = parse_timestamp(tw.get("createdAt") or tw.get("created_at") or data.get("generatedAt"))
            try:
                dt = datetime.fromisoformat(created.replace("Z", "+00:00"))
                if (now_ts - dt).total_seconds() > max_age_hours * 3600.0:
                    continue
            except ValueError:
                pass
            seen_post_ids.add(tid)
            url = f"https://x.com/{handle}/status/{tid}"
            raw_text = strip_html(str(tw.get("text") or "")).strip()
            if raw_text:
                headline = raw_text[:110] + ("…" if len(raw_text) > 110 else "")
                title = f"@{handle}: {headline}"
                snippet = raw_text[:500]
            else:
                title = f"X post by {display_name} (@{handle})"
                snippet = f"View original post by @{handle} on x.com."
            items.append(
                RawItem(
                    title=title,
                    url=url,
                    source=src["name"],
                    source_id=src["id"],
                    category=src["category"],
                    weight=int(src.get("weight", 4)),
                    published_at=created,
                    snippet=snippet,
                )
            )
            if len(items) >= max_items:
                return items
    return items


def _collect_follow_builders_podcasts(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    data = resp.json()
    max_items = int(src.get("max_items", 10))
    items: list[RawItem] = []
    seen: set[str] = set()
    for row in data.get("podcasts", []):
        if not isinstance(row, dict):
            continue
        title = strip_html(row.get("title") or "")
        pod_name = strip_html(row.get("name") or "Podcast")
        url = str(row.get("url") or "")
        if not title or not is_safe_http_url(url):
            continue
        guid = str(row.get("guid") or f"{pod_name}:{title}")
        if guid in seen:
            continue
        seen.add(guid)
        # Ensure unique canonical URL per episode when podcast points to channel homepage.
        if "#" not in url and guid:
            url = f"{url}#{hashlib.sha256(guid.encode('utf-8')).hexdigest()[:10]}"
        ts = parse_timestamp(row.get("publishedAt") or data.get("generatedAt"))
        summary = strip_html(row.get("transcript") or row.get("summary") or row.get("description") or "")[:500]
        items.append(
            RawItem(
                title=f"{pod_name}: {title}" if pod_name.lower() not in title.lower() else title,
                url=url,
                source=src["name"],
                source_id=src["id"],
                category=src["category"],
                weight=int(src.get("weight", 4)),
                published_at=ts,
                snippet=summary or f"Podcast episode from {pod_name}.",
            )
        )
        if len(items) >= max_items:
            break
    return items


def _collect_ai_news_radar(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
) -> list[RawItem]:
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    data = resp.json()
    rows = data.get("items_ai") or data.get("items") or []
    max_items = int(src.get("max_items", 15))
    items: list[RawItem] = []
    for row in rows[:max_items]:
        if not isinstance(row, dict):
            continue
        url = str(row.get("url") or row.get("link") or "")
        if not is_safe_http_url(url):
            continue
        title = strip_html(row.get("title") or "")
        if not title:
            continue
        summary = strip_html(row.get("summary") or row.get("snippet") or "")[:500]
        ts = parse_timestamp(
            row.get("published_at") or row.get("publishedAt") or row.get("date") or data.get("generated_at")
        )
        items.append(
            RawItem(
                title=title,
                url=url,
                source=src["name"],
                source_id=src["id"],
                category=src["category"],
                weight=int(src.get("weight", 4)),
                published_at=ts,
                snippet=summary,
            )
        )
    return items


def _evaluate_source_health(
    name: str,
    collected: list[RawItem],
    src: dict[str, Any],
) -> SourceHealth:
    count = len(collected)
    if count == 0:
        if src.get("type") == "deprecation_page":
            return SourceHealth(name, True, None, status="OK", item_count=0, newest_at=None)
        return SourceHealth(name, True, "No recent items returned", status="STALE", item_count=0, newest_at=None)
    newest = max(it.published_at for it in collected)
    max_age_days = float(src.get("max_age_days", 14.0))
    try:
        dt = datetime.fromisoformat(newest.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        age_days = (datetime.now(timezone.utc) - dt).total_seconds() / 86400.0
        if age_days > max_age_days:
            return SourceHealth(
                name,
                True,
                f"Newest item is {int(age_days)}d old (limit {int(max_age_days)}d)",
                status="STALE",
                item_count=count,
                newest_at=newest,
            )
    except ValueError:
        pass
    return SourceHealth(name, True, None, status="OK", item_count=count, newest_at=newest)


def collect_all(
    sources: list[dict[str, Any]],
    http_cfg: dict[str, Any],
    page_hashes: dict[str, Any] | None = None,
) -> tuple[list[RawItem], list[SourceHealth], dict[str, Any]]:
    """Fetch all enabled sources safely; one failure never stops the run."""
    session = requests.Session()
    session.headers.update({"User-Agent": http_cfg.get("user_agent", "AIIntelligenceHub/0.1")})
    all_items: list[RawItem] = []
    health: list[SourceHealth] = []
    new_hashes: dict[str, Any] = dict(page_hashes or {})

    for src in sources:
        if not src.get("enabled", True):
            continue
        name = src.get("name", src.get("id", "unknown"))
        src_type = src.get("type")
        category = src.get("category", "tools")
        if category not in ALLOWED_CATEGORIES:
            health.append(SourceHealth(name, False, f"Invalid category: {category}", status="FAIL"))
            continue
        source_items: list[RawItem] = []
        try:
            if src_type == "rss":
                source_items = _collect_rss(session, src, http_cfg)
            elif src_type == "hf_daily_papers":
                source_items = _collect_hf_daily_papers(session, src, http_cfg)
            elif src_type == "hf_trending_models":
                source_items = _collect_hf_trending_models(session, src, http_cfg)
            elif src_type == "arxiv":
                source_items = _collect_arxiv(session, src, http_cfg)
            elif src_type == "hackernews":
                source_items = _collect_hackernews(session, src, http_cfg)
            elif src_type == "deprecation_page":
                existing_entries = new_hashes.get(src["id"])
                typed_prev: dict[str, dict[str, dict[str, str]]] = {}
                if isinstance(existing_entries, dict):
                    typed_prev[src["id"]] = existing_entries
                source_items, entries = _collect_deprecation_page(session, src, http_cfg, typed_prev)
                new_hashes[src["id"]] = entries
            elif src_type == "follow_builders_x":
                source_items = _collect_follow_builders_x(session, src, http_cfg)
            elif src_type == "follow_builders_podcasts":
                source_items = _collect_follow_builders_podcasts(session, src, http_cfg)
            elif src_type == "ai_news_radar":
                source_items = _collect_ai_news_radar(session, src, http_cfg)
            elif src_type == "x_scweet":
                source_items = _collect_x_scweet(src)
            else:
                raise ValueError(f"Unsupported source type: {src_type}")
            all_items.extend(source_items)
            health.append(_evaluate_source_health(name, source_items, src))
        except Exception as exc:
            health.append(SourceHealth(name, False, str(exc)[:200], status="FAIL"))

    return all_items, health, new_hashes
