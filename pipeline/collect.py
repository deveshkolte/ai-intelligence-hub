"""Source collectors with timeouts, retries/backoff, and per-source health."""

from __future__ import annotations

import asyncio
import hashlib
import os
import tempfile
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

    def to_dict(self) -> dict[str, Any]:
        return {"source": self.source, "ok": self.ok, "error": self.error}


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
    for entry in parsed.entries[:max_items]:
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
    return items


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


def _collect_deprecation_page(
    session: requests.Session,
    src: dict[str, Any],
    http_cfg: dict[str, Any],
    prev_hashes: dict[str, str],
) -> tuple[list[RawItem], str]:
    resp = _http_get(
        session,
        src["url"],
        timeout_sec=http_cfg["timeout_sec"],
        max_retries=http_cfg["max_retries"],
        backoff_sec=http_cfg["backoff_sec"],
    )
    plain = strip_html(resp.text)
    digest = hashlib.sha256(plain.encode("utf-8")).hexdigest()[:16]
    prev = prev_hashes.get(src["id"])
    items: list[RawItem] = []
    if prev and prev != digest:
        items.append(
            RawItem(
                title=f"{src['name']} changed — check for model shutdowns or pricing updates",
                url=src["url"],
                source=src["name"],
                source_id=src["id"],
                category="alerts",
                weight=int(src.get("weight", 5)),
                published_at=_now_iso(),
                snippet=f"Page content hash changed ({prev[:8]} -> {digest[:8]}).",
            )
        )
    return items, digest


def _collect_x_twscrape(src: dict[str, Any]) -> list[RawItem]:
    """Fetch recent posts from curated AI accounts via vladkens/twscrape.

    Requires a burner X account cookie string ("auth_token=...; ct0=...") in the
    env var named by `cookie_env` (default: X_COOKIES). Never stores cookies on disk
    outside a temporary SQLite file deleted right after the fetch.
    """
    cookie_env = src.get("cookie_env", "X_COOKIES")
    cookies = os.getenv(cookie_env, "").strip()
    if not cookies:
        raise RuntimeError(
            f"{cookie_env} secret not set — add burner X cookie (auth_token=...; ct0=...) to enable"
        )

    try:
        from twscrape import API  # type: ignore[import-not-found]
    except ImportError as exc:
        raise RuntimeError(
            "twscrape not installed — install optional extra with `pip install -e '.[x]'`"
        ) from exc

    handles: list[str] = [str(h).lstrip("@").strip() for h in (src.get("handles") or []) if str(h).strip()]
    max_per_handle = int(src.get("max_per_handle", 2))
    delay_sec = float(src.get("delay_sec", 2.0))
    category = src.get("category", "people")
    weight = int(src.get("weight", 5))
    name = src.get("name", "X (AI Voices)")
    source_id = src.get("id", "x-ai-voices")

    async def _fetch_async() -> list[RawItem]:
        collected: list[RawItem] = []
        with tempfile.TemporaryDirectory(prefix="twscrape_") as tmpdir:
            db_path = os.path.join(tmpdir, "accounts.db")
            api = API(db_path)
            await api.pool.add_account(
                username="aih_burner",
                password="unused_cookie_mode",
                email="burner@example.invalid",
                email_password="unused_cookie_mode",
                cookies=cookies,
            )
            await api.pool.login_all()
            for idx, handle in enumerate(handles):
                if idx > 0 and delay_sec > 0:
                    await asyncio.sleep(delay_sec)
                user = await api.user_by_login(handle)
                if not user:
                    continue
                fetched = 0
                async for tweet in api.user_tweets(user.id, limit=max(5, max_per_handle * 2)):
                    if getattr(tweet, "retweetedTweet", None) is not None:
                        continue
                    text = strip_html(getattr(tweet, "rawContent", "") or "")
                    if not text:
                        continue
                    tweet_id = str(getattr(tweet, "id", ""))
                    if not tweet_id:
                        continue
                    url = f"https://x.com/{handle}/status/{tweet_id}"
                    title = f"@{handle}: {text[:110]}{'…' if len(text) > 110 else ''}"
                    ts = parse_timestamp(getattr(tweet, "date", None))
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
                    fetched += 1
                    if fetched >= max_per_handle:
                        break
        return collected

    return asyncio.run(_fetch_async())


def collect_all(
    sources: list[dict[str, Any]],
    http_cfg: dict[str, Any],
    page_hashes: dict[str, str] | None = None,
) -> tuple[list[RawItem], list[SourceHealth], dict[str, str]]:
    """Fetch all enabled sources safely; one failure never stops the run."""
    session = requests.Session()
    session.headers.update({"User-Agent": http_cfg.get("user_agent", "AIIntelligenceHub/0.1")})
    all_items: list[RawItem] = []
    health: list[SourceHealth] = []
    new_hashes: dict[str, str] = dict(page_hashes or {})

    for src in sources:
        if not src.get("enabled", True):
            continue
        name = src.get("name", src.get("id", "unknown"))
        src_type = src.get("type")
        category = src.get("category", "tools")
        if category not in ALLOWED_CATEGORIES:
            health.append(SourceHealth(name, False, f"Invalid category: {category}"))
            continue
        try:
            if src_type == "rss":
                all_items.extend(_collect_rss(session, src, http_cfg))
            elif src_type == "hf_daily_papers":
                all_items.extend(_collect_hf_daily_papers(session, src, http_cfg))
            elif src_type == "hf_trending_models":
                all_items.extend(_collect_hf_trending_models(session, src, http_cfg))
            elif src_type == "arxiv":
                all_items.extend(_collect_arxiv(session, src, http_cfg))
            elif src_type == "hackernews":
                all_items.extend(_collect_hackernews(session, src, http_cfg))
            elif src_type == "deprecation_page":
                items, digest = _collect_deprecation_page(session, src, http_cfg, new_hashes)
                new_hashes[src["id"]] = digest
                all_items.extend(items)
            elif src_type == "x_twscrape":
                all_items.extend(_collect_x_twscrape(src))
            else:
                raise ValueError(f"Unsupported source type: {src_type}")
            health.append(SourceHealth(name, True, None))
        except Exception as exc:
            health.append(SourceHealth(name, False, str(exc)[:200]))

    return all_items, health, new_hashes
