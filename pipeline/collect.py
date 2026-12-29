"""Source collectors with timeouts, retries/backoff, and per-source health."""

from __future__ import annotations

import hashlib
import os
import random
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


def _clamp_future(dt: datetime) -> datetime:
    """Prevent future-dated feeds (e.g. 2026-12-31 typos) from hijacking Latest sorting."""
    now = datetime.now(timezone.utc)
    return now if dt > now else dt


def parse_timestamp(value: Any) -> str:
    """Parse common RSS/ISO/epoch timestamps into ISO-8601 UTC string, clamped to now."""
    if value is None or value == "":
        return _now_iso()
    if isinstance(value, (int, float)):
        dt = datetime.fromtimestamp(value, tz=timezone.utc)
        return _clamp_future(dt).isoformat().replace("+00:00", "Z")
    if isinstance(value, time.struct_time):
        dt = datetime(*value[:6], tzinfo=timezone.utc)
        return _clamp_future(dt).isoformat().replace("+00:00", "Z")
    raw = str(value).strip()
    if not raw:
        return _now_iso()
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return _clamp_future(dt.astimezone(timezone.utc)).isoformat().replace("+00:00", "Z")
    except ValueError:
        pass
    try:
        dt = parsedate_to_datetime(raw)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return _clamp_future(dt.astimezone(timezone.utc)).isoformat().replace("+00:00", "Z")
    except (ValueError, TypeError):
        return _now_iso()


_YT_LAST_CALL_TS = [0.0]


def _http_get(
    session: requests.Session,
    url: str,
    *,
    timeout_sec: int,
    max_retries: int,
    backoff_sec: float,
    params: dict[str, Any] | None = None,
) -> requests.Response:
    is_youtube = "youtube.com/feeds" in url
    headers = None
    if is_youtube:
        headers = {
            "User-Agent": (
                "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) "
                "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36"
            ),
            "Accept": "application/atom+xml,application/xml,text/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
        }
        max_retries = max(max_retries, 3)
        backoff_sec = max(backoff_sec, 2.5)
    last_exc: Exception | None = None
    for attempt in range(max_retries + 1):
        if is_youtube:
            elapsed = time.monotonic() - _YT_LAST_CALL_TS[0]
            if _YT_LAST_CALL_TS[0] > 0 and elapsed < 1.8:
                time.sleep(1.8 - elapsed + random.uniform(0.0, 0.5))
            _YT_LAST_CALL_TS[0] = time.monotonic()
        try:
            resp = session.get(url, params=params, headers=headers, timeout=timeout_sec)
            resp.raise_for_status()
            return resp
        except requests.HTTPError as exc:
            last_exc = exc
            status = exc.response.status_code if exc.response is not None else 0
            # Fail fast on permanent client errors instead of wasting retries.
            if status in (400, 401, 403, 404, 410):
                raise RuntimeError(f"GET failed with HTTP {status}: {url}") from exc
            if attempt < max_retries:
                jitter = random.uniform(0.0, 0.7) if is_youtube else 0.0
                time.sleep(backoff_sec * (2**attempt) + jitter)
        except requests.RequestException as exc:
            last_exc = exc
            if attempt < max_retries:
                jitter = random.uniform(0.0, 0.7) if is_youtube else 0.0
                time.sleep(backoff_sec * (2**attempt) + jitter)
    raise RuntimeError(f"GET failed after {max_retries + 1} attempts: {last_exc}")


_PRERELEASE_RE = re.compile(
    r"(?:[-._+](?:nightly|alpha|beta|rc\d*|canary|dev)|^nightly[-_.]|\bnightly\b)",
    re.IGNORECASE,
)

_MINOR_STATUS_PHRASES = (
    "support request",
    "creating new support",
    "help center",
    "billing portal",
    "status page",
    "unable to make purchases",
    "make purchases in the",
    "scheduled site maintenance",
)


def is_prerelease_tag(title: str) -> bool:
    """Return True for nightly/alpha/beta/rc/canary/dev release tags."""
    return bool(_PRERELEASE_RE.search(title or ""))


def is_minor_status_incident(title: str, snippet: str = "") -> bool:
    """Return True for non-API support-desk or billing-UI blips on status feeds."""
    hay = f"{title} {snippet}".lower()
    return any(phrase in hay for phrase in _MINOR_STATUS_PHRASES)


_YT_URL_RE = re.compile(r"https?://[^\s<>\"')\]\[]+", re.IGNORECASE)
_YT_PROMO_LINE_RE = re.compile(
    r"(?:patreon|sponsored by|brought to you by|sponsorship|brand inquiries|business inquiries|"
    r"follow me|subscribe\s+if|subscribe to|free pdf|free playbook|free guide|free credits|"
    r"try leading|launch your own|download\s+.+\s+for free|try cloudroom|cloudroom\.dev/try|"
    r"^cloudroom\s*:|join the\s+|ai advantage club|join my|my links|my skills|connect with me|"
    r"instagram:|linkedin:|twitter:|tiktok:|newsletter:|affiliate|discount code|use code|"
    r"coupon|merch|buy me a coffee|waitlist|^[_=\-━─]{4,})",
    re.IGNORECASE,
)
_YT_PROMO_HOST_RE = re.compile(
    r"(?:patreon\.com|instagram\.com|tiktok\.com|linkedin\.com|twitter\.com|x\.com|"
    r"facebook\.com|discord\.gg|discord\.com|beehiiv\.com|stan\.store|bit\.ly|linktr\.ee|"
    r"skool\.com|ko-fi\.com|buymeacoffee\.com|youtube\.com|youtu\.be|t\.me|"
    r"stayingahead\.com|futuretools\.io|cloudroom\.dev/try|hostinger\.com|crusoecloud\.com|"
    r"amzn\.to|amazon\.com)",
    re.IGNORECASE,
)


def is_yt_promo_url(url: str) -> bool:
    """Return True for sponsor/funnel/social/malformed URLs inside YouTube descriptions."""
    if not url or "[" in url or "]" in url:
        return True
    return bool(_YT_PROMO_HOST_RE.search(url))


def extract_youtube_knowledge(raw_desc: str) -> tuple[str, list[str]]:
    """Extract newline-preserved summary/chapters + non-promo primary source URLs."""
    if not raw_desc:
        return "", []
    text = raw_desc.replace("&amp;", "&").replace("&lt;", "<").replace("&gt;", ">")
    links: list[str] = []
    for match in _YT_URL_RE.findall(text):
        cleaned_url = match.rstrip(".,;:!?")
        if not is_safe_http_url(cleaned_url):
            continue
        if is_yt_promo_url(cleaned_url):
            continue
        if cleaned_url not in links:
            links.append(cleaned_url)
        if len(links) >= 6:
            break

    kept_lines: list[str] = []
    for line in text.splitlines():
        s = strip_html(line).strip()
        if not s:
            continue
        if _YT_PROMO_LINE_RE.search(s):
            continue
        if re.fullmatch(r"https?://\S+", s):
            continue
        kept_lines.append(s)
    snippet = "\n".join(kept_lines)[:600]
    return snippet, links


_WP_FOOTER_RE = re.compile(r"\s*The post\s+.+?\s+appeared first on\b.*$", re.IGNORECASE)
_TCO_URL_RE = re.compile(r"\s*https?://t\.co/[A-Za-z0-9]+\s*", re.IGNORECASE)
_BILINGUAL_EN_PAREN_RE = re.compile(r"[（(]\s*([A-Za-z0-9][^）)]{4,140})\s*[）)]")


def clean_bilingual_status(text: str) -> str:
    """For bilingual status feeds (e.g. DeepSeek CJK + English parens), extract the English phrase."""
    if not text:
        return ""
    if not is_mostly_english(text):
        match = _BILINGUAL_EN_PAREN_RE.search(text)
        if match:
            return match.group(1).strip()
    return text.strip()


def clean_rss_boilerplate(snippet: str, source: str = "") -> str:
    """Strip useless boilerplate snippets (Lobsters 'Comments', WP footers, bare category tags)."""
    s = (snippet or "").strip()
    if not s:
        return ""
    s = _WP_FOOTER_RE.sub("", s).strip()
    sl = s.lower()
    src_l = (source or "").lower()
    if sl in {"comments", "comment", "read more", "continue reading"}:
        return ""
    if "lobsters" in src_l and sl.startswith("comments"):
        return ""
    if "google research" in src_l and len(s) < 40 and "." not in s and ":" not in s:
        return ""
    return s


def clean_follow_builders_text(raw: str) -> str:
    """Strip trailing/inline t.co links and whitespace from follow-builders X previews."""
    if not raw:
        return ""
    return _TCO_URL_RE.sub(" ", raw).strip()
def _extract_yt_raw_summary(entry: Any) -> str:
    summary = entry.get("summary") or entry.get("description") or ""
    if summary:
        return str(summary)
    media_group = entry.get("media_group") or []
    if isinstance(media_group, list):
        for mg in media_group:
            if isinstance(mg, dict) and mg.get("description"):
                return str(mg["description"])
    return ""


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
    keywords = [str(k).lower() for k in (src.get("keywords") or [])]
    exclude_keywords = [str(k).lower() for k in (src.get("exclude_keywords") or [])]
    is_youtube = "youtube.com/feeds" in src.get("url", "")
    skip_shorts = bool(src.get("skip_shorts", is_youtube))
    is_gh_releases = "releases.atom" in src.get("url", "").lower()
    skip_prereleases = bool(src.get("skip_prereleases", is_gh_releases))
    is_status_feed = src.get("id") == "openai-status" or "status." in src.get("url", "").lower()
    items: list[RawItem] = []
    for entry in parsed.entries:
        link = entry.get("link", "")
        if not is_safe_http_url(link):
            continue
        if skip_shorts and "/shorts/" in link.lower():
            continue
        other_links: list[str] = []
        if is_youtube:
            snippet, other_links = extract_youtube_knowledge(_extract_yt_raw_summary(entry))
        else:
            snippet = clean_rss_boilerplate(
                strip_html(entry.get("summary") or entry.get("description") or "")[:500],
                src["name"],
            )
        title = strip_html(entry.get("title", ""))
        if is_status_feed:
            title = clean_bilingual_status(title)
            snippet = clean_bilingual_status(snippet)
        # Bluesky native RSS omits <title>; derive a clean headline from summary text.
        if not title and snippet:
            head = snippet[:110]
            if len(snippet) > 110 and " " in head:
                head = head.rsplit(" ", 1)[0]
            title = f"{head}…" if len(snippet) > 110 else head
        if not title:
            continue
        if is_gh_releases and skip_prereleases and is_prerelease_tag(title):
            continue
        if is_status_feed and is_minor_status_incident(title, snippet):
            continue
        if keywords or exclude_keywords:
            hay = f"{title} {snippet}".lower()
            if exclude_keywords and any(ex in hay for ex in exclude_keywords):
                continue
            if keywords and not any(kw in hay for kw in keywords):
                continue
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
                other_links=other_links,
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
    min_likes = int(src.get("min_likes", 0))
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
        downloads = int(row.get("downloads") or 0)
        likes = int(row.get("likes") or 0)
        if min_likes > 0 and likes < min_likes:
            continue
        pipeline_tag = row.get("pipeline_tag") or "model"
        ts = parse_timestamp(row.get("lastModified") or row.get("createdAt"))
        stats = f"{likes:,} likes"
        if downloads > 0:
            stats += f" · {downloads:,} downloads"
        items.append(
            RawItem(
                title=f"Trending open-weight model: {model_id}",
                url=url,
                source=src["name"],
                source_id=src["id"],
                category=src["category"],
                weight=int(src.get("weight", 3)),
                published_at=ts,
                snippet=f"Open-weight {pipeline_tag} model trending on Hugging Face ({stats}).",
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
    r"\b(?:\d{4}-\d{2}-\d{2}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{1,2},?\s+20\d{2}|\d{1,2}/\d{1,2}/\d{2,4})\b",
    re.IGNORECASE,
)


def _map_deprecation_headers(headers: list[str]) -> dict[str, int] | None:
    lowered = [h.lower() for h in headers]
    model_idx = next(
        (i for i, h in enumerate(lowered) if any(k in h for k in ("model", "affected"))),
        None,
    )
    if model_idx is None:
        return None
    date_idx = next(
        (i for i, h in enumerate(lowered) if any(k in h for k in ("shutdown", "retirement", "deprecat")) and i != model_idx),
        None,
    )
    if date_idx is None:
        date_idx = next((i for i, h in enumerate(lowered) if "date" in h), None)
    repl_idx = next(
        (i for i, h in enumerate(lowered) if any(k in h for k in ("replacement", "recommended"))),
        None,
    )
    status_idx = next(
        (i for i, h in enumerate(lowered) if any(k in h for k in ("status", "state"))),
        None,
    )
    return {
        "model": model_idx,
        "date": date_idx if date_idx is not None else -1,
        "replacement": repl_idx if repl_idx is not None else -1,
        "status": status_idx if status_idx is not None else -1,
    }


def parse_deprecation_entries(raw_text: str) -> dict[str, dict[str, str]]:
    """Extract structured deprecation entries (model, date, replacement) using table headers.

    Supports Groq (Deprecated Model | Shutdown Date | Recommended Replacement),
    OpenAI (Shutdown date | Affected model | Status | Recommended replacement | Notice date),
    and Anthropic (API model name | Current state | Deprecated | Tentative retirement date).
    """
    entries: dict[str, dict[str, str]] = {}
    col_map: dict[str, int] | None = None

    def _process_row(cells: list[str], *, is_header: bool = False) -> None:
        nonlocal col_map
        cleaned = [strip_html(c).strip() for c in cells]
        if not any(cleaned):
            return
        maybe_map = _map_deprecation_headers(cleaned)
        if maybe_map is not None and (is_header or not _DATE_TOKEN_RE.search(" ".join(cleaned))):
            col_map = maybe_map
            return
        if col_map is None:
            return
        if col_map["model"] >= len(cleaned):
            return
        model = re.sub(r"\s+,", ",", cleaned[col_map["model"]][:120].strip())
        model = re.sub(r"\s{2,}", " ", model)
        if not model or len(model) < 3 or model.lower() in {"model", "n/a", "—", "-"}:
            return
        # Guard against accidentally treating a bare date as a model name.
        if _DATE_TOKEN_RE.fullmatch(model):
            return

        date_val = ""
        if 0 <= col_map["date"] < len(cleaned):
            date_val = cleaned[col_map["date"]]
        if not date_val or date_val.lower() in {"n/a", "—", "-"}:
            m = _DATE_TOKEN_RE.search(" ".join(cleaned))
            date_val = m.group(0) if m else "unspecified"
        else:
            m = _DATE_TOKEN_RE.search(date_val)
            if m:
                date_val = m.group(0)

        replacement = "unspecified"
        if 0 <= col_map["replacement"] < len(cleaned):
            cand = cleaned[col_map["replacement"]].strip()
            if cand and cand not in {"—", "-", "N/A", "n/a"}:
                replacement = re.sub(r"\s+,", ",", cand[:120])

        status = ""
        if 0 <= col_map["status"] < len(cleaned):
            status = cleaned[col_map["status"]].strip()[:40]

        rec = {
            "model": model,
            "date": date_val,
            "replacement": replacement,
        }
        if status:
            rec["status"] = status
        entries[model.lower()] = rec

    for row_html in _HTML_ROW_RE.findall(raw_text):
        cells = _HTML_CELL_RE.findall(row_html)
        if cells:
            _process_row(cells, is_header=("<th" in row_html.lower() and "<td" not in row_html.lower()))

    if not entries:
        col_map = None
        for line in raw_text.splitlines():
            s = line.strip()
            if s.startswith("|") and s.endswith("|") and "---" not in s:
                _process_row([p.strip() for p in s.strip("|").split("|")])

    return entries


def _parse_deprecation_date(raw: str) -> datetime | None:
    """Parse common deprecation table dates (YYYY-MM-DD, MM/DD/YY, 'Jan 6, 2027', 'June 9, 2027')."""
    text = (raw or "").strip()
    if not text or text.lower() in {"unspecified", "n/a", "-", "—"}:
        return None
    for fmt in ("%Y-%m-%d", "%m/%d/%y", "%m/%d/%Y", "%b %d, %Y", "%B %d, %Y", "%b. %d, %Y", "%b %d %Y"):
        try:
            return datetime.strptime(text, fmt).replace(tzinfo=timezone.utc)
        except ValueError:
            continue
    return None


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
    emitted_keys: set[str] = set()
    now_dt = datetime.now(timezone.utc)

    # 1. Alert on specific new or changed structured entries after baseline capture.
    if previous:
        for key, entry in current.items():
            old = previous.get(key)
            if old == entry:
                continue
            status = "new" if old is None else "updated"
            title = f"{src['name']}: {entry['model']} ({status}, {entry['date']})"
            snippet = f"Model: {entry['model']}. Date: {entry['date']}. Replacement: {entry['replacement']}."
            entry_url = f"{src['url']}?aih_dep={hashlib.sha256(key.encode('utf-8')).hexdigest()[:10]}"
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
            emitted_keys.add(key)

    # 2. Always surface imminent/upcoming (-30d to +180d) scheduled shutdowns (max 10 nearest).
    upcoming_window: list[tuple[float, str, dict[str, str], datetime]] = []
    for key, entry in current.items():
        if key in emitted_keys:
            continue
        dep_dt = _parse_deprecation_date(entry.get("date", ""))
        if dep_dt is None:
            continue
        delta_days = (dep_dt - now_dt).total_seconds() / 86400.0
        if -30.0 <= delta_days <= 180.0:
            upcoming_window.append((abs(delta_days), key, entry, dep_dt))
    upcoming_window.sort(key=lambda row: row[0])

    for _, key, entry, dep_dt in upcoming_window[: int(src.get("max_alerts", 10))]:
        delta_days = int(round((dep_dt - now_dt).total_seconds() / 86400.0))
        if delta_days > 0:
            timing = f"retires in {delta_days}d · {entry['date']}"
        elif delta_days == 0:
            timing = f"retires today · {entry['date']}"
        else:
            timing = f"retired {abs(delta_days)}d ago · {entry['date']}"
        title = f"{entry['model']} ({timing})"
        repl = entry.get("replacement", "unspecified")
        snippet = (
            f"Official {src['name'].replace(' Deprecations', '')} deprecation schedule. "
            f"Model: {entry['model']}. Shutdown date: {entry['date']}. "
            f"Replacement: {repl}."
        )
        entry_url = f"{src['url']}?aih_dep={hashlib.sha256(key.encode('utf-8')).hexdigest()[:10]}"
        pub_iso = dep_dt.isoformat().replace("+00:00", "Z") if dep_dt < now_dt else _now_iso()
        items.append(
            RawItem(
                title=title[:140],
                url=entry_url,
                source=src["name"],
                source_id=src["id"],
                category="alerts",
                weight=int(src.get("weight", 5)),
                published_at=pub_iso,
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
    - English-only previews (HTML-stripped, truncated).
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
            raw_text = clean_follow_builders_text(strip_html(str(tw.get("text") or "")))
            if not raw_text or len(raw_text) < 24:
                continue
            if not is_mostly_english(raw_text):
                continue
            fb_keywords = [str(k).lower() for k in (src.get("keywords") or [])]
            if fb_keywords and not any(k in raw_text.lower() for k in fb_keywords):
                continue
            headline = raw_text[:110] + ("…" if len(raw_text) > 110 else "")
            title = f"@{handle}: {headline}"
            snippet = raw_text[:500]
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


def is_mostly_english(text: str) -> bool:
    """Return False when text contains significant CJK/non-Latin scripts."""
    if not text:
        return True
    non_ascii_letters = sum(1 for ch in text if "\u4e00" <= ch <= "\u9fff" or "\u3040" <= ch <= "\u30ff" or "\uac00" <= ch <= "\ud7af")
    if non_ascii_letters >= 4:
        return False
    return True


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
    for row in rows:
        if not isinstance(row, dict):
            continue
        url = str(row.get("url") or row.get("link") or "")
        if not is_safe_http_url(url):
            continue
        title = strip_html(row.get("title") or "")
        if not title:
            continue
        summary = strip_html(row.get("summary") or row.get("snippet") or "")[:500]
        if not is_mostly_english(f"{title} {summary}"):
            continue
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
        if len(items) >= max_items:
            break
    return items


def _evaluate_source_health(
    name: str,
    collected: list[RawItem],
    src: dict[str, Any],
    *,
    parsed_entry_count: int | None = None,
) -> SourceHealth:
    count = len(collected)
    if src.get("type") == "deprecation_page":
        entry_n = int(parsed_entry_count or 0)
        if entry_n == 0:
            return SourceHealth(
                name,
                True,
                "Parser extracted 0 structured entries (likely JS-rendered page)",
                status="STALE",
                item_count=0,
                newest_at=None,
            )
        return SourceHealth(name, True, None, status="OK", item_count=entry_n, newest_at=None)
    if count == 0:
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
        parsed_entry_count: int | None = None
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
                parsed_entry_count = len(entries)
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
            health.append(_evaluate_source_health(name, source_items, src, parsed_entry_count=parsed_entry_count))
        except Exception as exc:
            health.append(SourceHealth(name, False, str(exc)[:200], status="FAIL"))

    return all_items, health, new_hashes
