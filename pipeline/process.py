"""Deduplication, cross-source merging, prefilter scoring, and retention."""

from __future__ import annotations

import math
import re
from datetime import datetime, timedelta, timezone
from difflib import SequenceMatcher
from typing import Any

from .collect import RawItem
from .url_utils import canonicalize_url, is_safe_http_url, item_id_from_url

_ARXIV_ID_RE = re.compile(r"\b(\d{4}\.\d{4,5})(?:v\d+)?\b")
_VERSION_ONLY_RE = re.compile(
    r"^(?:(?:(?:patch\s+)?release|foundry-sdk|bedrock-sdk|vertex-sdk|[a-z0-9._-]+==)\s*[-:]?\s*)?"
    r"[vbr]?\d+(?:\.\d+){0,3}(?:[-+][A-Za-z0-9.]+)?$",
    re.IGNORECASE,
)
_PACKAGE_PIN_RE = re.compile(r"^[a-z0-9._-]+==\d+(?:\.\d+){0,3}(?:[-+][A-Za-z0-9.]+)?$", re.IGNORECASE)


def extract_arxiv_id(url: str) -> str | None:
    match = _ARXIV_ID_RE.search(url or "")
    return match.group(1) if match else None


def normalize_release_title(title: str, source: str) -> str:
    clean = title.strip()
    if clean.lower().startswith(source.lower()):
        return clean
    if _VERSION_ONLY_RE.fullmatch(clean) or _PACKAGE_PIN_RE.fullmatch(clean):
        return f"{source} {clean}"
    return clean


_STOP_WORDS = frozenset(
    {
        "the", "and", "for", "with", "that", "this", "from", "are", "was", "were",
        "how", "why", "what", "when", "into", "over", "about", "your", "new", "our",
        "has", "have", "had", "not", "but", "can", "will", "its", "all", "out",
    }
)


def _title_tokens(text: str) -> set[str]:
    words = re.findall(r"[a-z0-9]+", text.lower())
    return {w for w in words if len(w) >= 3 and w not in _STOP_WORDS}


def titles_are_similar(a: str, b: str, threshold: float = 0.82) -> bool:
    na = re.sub(r"[^a-z0-9]+", " ", a.lower()).strip()
    nb = re.sub(r"[^a-z0-9]+", " ", b.lower()).strip()
    if not na or not nb:
        return False
    if len(na) < 18 or len(nb) < 18:
        return na == nb
    if SequenceMatcher(None, na, nb).ratio() >= threshold:
        return True
    ta, tb = _title_tokens(a), _title_tokens(b)
    if len(ta) >= 4 and len(tb) >= 4:
        jaccard = len(ta & tb) / len(ta | tb)
        if jaccard >= 0.72:
            return True
    return False


def _parse_dt(iso_str: str) -> datetime:
    try:
        dt = datetime.fromisoformat(iso_str.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except (ValueError, AttributeError):
        return datetime.now(timezone.utc)


def count_keyword_matches(text: str, keywords: list[str]) -> int:
    lowered = text.lower()
    return sum(1 for kw in keywords if kw.lower() in lowered)


def compute_prefilter_score(
    *,
    weight: int,
    keyword_matches: int,
    extra_sources: int,
    published_at: str,
    now: datetime | None = None,
    max_age_penalty: int = 8,
) -> int:
    """Deterministic no-LLM score from the project spec, with capped age decay.

    source_weight (1-5) + keyword_matches + 2 * extra_sources - min(floor(age_hours / 6), max_age_penalty)
    """
    ref_now = now or datetime.now(timezone.utc)
    age_hours = max(0.0, (ref_now - _parse_dt(published_at)).total_seconds() / 3600.0)
    age_penalty = min(math.floor(age_hours / 6.0), int(max_age_penalty))
    return int(weight) + int(keyword_matches) + (2 * int(extra_sources)) - int(age_penalty)


def select_diverse_candidates(
    items: list[dict[str, Any]],
    *,
    limit: int = 30,
    per_source_cap: int = 3,
    release_source_cap: int = 1,
) -> list[dict[str, Any]]:
    """Select top items while capping single sources and GitHub release repos."""
    selected: list[dict[str, Any]] = []
    overflow: list[dict[str, Any]] = []
    counts: dict[str, int] = {}

    for item in items:
        if len(selected) >= limit:
            break
        src = item.get("source", "unknown")
        is_release = "releases" in src.lower()
        cap = release_source_cap if is_release else per_source_cap
        if counts.get(src, 0) < cap:
            selected.append(item)
            counts[src] = counts.get(src, 0) + 1
        elif not is_release:
            overflow.append(item)

    if len(selected) < limit:
        selected.extend(overflow[: limit - len(selected)])
    return selected


def dedupe_and_score(
    raw_items: list[RawItem],
    keywords: list[str],
    *,
    now: datetime | None = None,
) -> list[dict[str, Any]]:
    """Normalize URLs, merge duplicates across sources, and compute prefilter scores."""
    ref_now = now or datetime.now(timezone.utc)
    by_id: dict[str, dict[str, Any]] = {}
    alert_key_to_id: dict[tuple[str, str], str] = {}
    arxiv_to_id: dict[str, str] = {}
    sources_seen: dict[str, set[str]] = {}

    for raw in raw_items:
        if not is_safe_http_url(raw.url):
            continue
        canonical = canonicalize_url(raw.url)
        clean_title = normalize_release_title(raw.title, raw.source)
        arxiv_id = extract_arxiv_id(canonical)
        item_id = arxiv_to_id.get(arxiv_id) if arxiv_id else None

        norm_alert_key: tuple[str, str] | None = None
        if raw.category == "alerts":
            norm_title = re.sub(r"[^a-z0-9]+", " ", clean_title.lower()).strip()
            norm_alert_key = (raw.source.lower(), norm_title)
            if item_id is None and norm_alert_key in alert_key_to_id:
                item_id = alert_key_to_id[norm_alert_key]

        if item_id is None:
            candidate_id = item_id_from_url(canonical)
            if candidate_id in by_id:
                item_id = candidate_id
            elif raw.category != "alerts":
                for existing_id, existing_item in by_id.items():
                    if titles_are_similar(clean_title, existing_item["title"]):
                        item_id = existing_id
                        break
            if item_id is None:
                item_id = candidate_id

        if norm_alert_key is not None:
            alert_key_to_id[norm_alert_key] = item_id

        if arxiv_id:
            arxiv_to_id[arxiv_id] = item_id
        safe_other = [u for u in raw.other_links if is_safe_http_url(u)]

        if item_id not in by_id:
            sources_seen[item_id] = {raw.source}
            deterministic_ai: float | None = None
            if raw.category == "alerts":
                deterministic_ai = 9.0 if "deprecat" in raw.source.lower() else 7.0
            by_id[item_id] = {
                "id": item_id,
                "title": clean_title,
                "url": canonical,
                "source": raw.source,
                "other_links": list(dict.fromkeys(safe_other)),
                "category": raw.category,
                "published_at": raw.published_at,
                "score": 0,
                "ai_score": deterministic_ai,
                "summary": None,
                "why_it_matters": None,
                "term": None,
                "snippet": raw.snippet.strip()[:600] or None,
                "_weight": raw.weight,
                "_snippet": raw.snippet,
            }
        else:
            existing = by_id[item_id]
            sources_seen[item_id].add(raw.source)
            existing["_weight"] = max(existing["_weight"], raw.weight)
            for link in [canonical, *safe_other]:
                if link != existing["url"] and link not in existing["other_links"]:
                    existing["other_links"].append(link)
            if raw.snippet and raw.snippet not in existing["_snippet"]:
                combined = f"{existing['_snippet']} {raw.snippet}".strip()
                existing["_snippet"] = combined[:600]
                existing["snippet"] = existing["_snippet"][:600] or None
            if _parse_dt(raw.published_at) < _parse_dt(existing["published_at"]):
                existing["published_at"] = raw.published_at

    items: list[dict[str, Any]] = []
    for item_id, item in by_id.items():
        extra = max(0, len(sources_seen[item_id]) - 1)
        kw_matches = count_keyword_matches(
            f"{item['title']} {item['_snippet']}", keywords
        )
        item["score"] = compute_prefilter_score(
            weight=item["_weight"],
            keyword_matches=kw_matches,
            extra_sources=extra,
            published_at=item["published_at"],
            now=ref_now,
        )
        items.append(item)

    items.sort(key=lambda x: (x["score"], x["published_at"]), reverse=True)
    return items


def final_rank_score(item: dict[str, Any], *, now: datetime | None = None) -> float:
    """Compute Phase 4 ranking score: final = AI score + source weight - age penalty.

    Unscored items return -1.0 so they always sort below AI-scored items by prefilter score.
    """
    ai_score = item.get("ai_score")
    if ai_score is None:
        return -1.0
    ref_now = now or datetime.now(timezone.utc)
    weight = int(item.get("_weight", item.get("source_weight", item.get("weight", 3))))
    age_hours = max(0.0, (ref_now - _parse_dt(item.get("published_at", ""))).total_seconds() / 3600.0)
    age_penalty = min(math.floor(age_hours / 12.0), 6)
    return float(ai_score) + weight - age_penalty


def sort_items_ranked(items: list[dict[str, Any]], *, now: datetime | None = None) -> list[dict[str, Any]]:
    ref_now = now or datetime.now(timezone.utc)
    return sorted(
        items,
        key=lambda x: (
            final_rank_score(x, now=ref_now),
            x.get("score", 0),
            x.get("published_at", ""),
        ),
        reverse=True,
    )


def merge_with_cache(
    fresh_items: list[dict[str, Any]],
    cached_items: list[dict[str, Any]],
    *,
    retention_days: int = 30,
    now: datetime | None = None,
) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    """Merge fresh items with 30-day cached state.

    Returns (all_retained_items, newly_seen_items_for_llm).
    Already-scored cached items keep their AI fields and are NOT re-sent to the LLM.
    """
    ref_now = now or datetime.now(timezone.utc)
    cutoff = ref_now - timedelta(days=retention_days)

    retained: dict[str, dict[str, Any]] = {}
    for old in cached_items:
        if _parse_dt(old.get("published_at", "")) >= cutoff:
            retained[old["id"]] = old

    new_for_llm: list[dict[str, Any]] = []
    for item in fresh_items:
        if _parse_dt(item.get("published_at", "")) < cutoff:
            continue
        item_id = item["id"]
        if item_id in retained:
            existing = retained[item_id]
            merged_links = list(
                dict.fromkeys([*existing.get("other_links", []), *item.get("other_links", [])])
            )
            existing["other_links"] = merged_links
            existing["score"] = max(int(existing.get("score", 0)), int(item["score"]))
            # Upgrade legacy link-only follow-builders placeholders when real preview arrives.
            old_snip = (existing.get("snippet") or "").lower()
            if "raw post text omitted" in old_snip and item.get("snippet"):
                existing["title"] = item["title"]
                existing["snippet"] = item["snippet"]
                existing["_snippet"] = item.get("_snippet", item["snippet"])
            # For already-retired deprecation rows, preserve the real earlier retirement date.
            if item.get("category") == "alerts" and _parse_dt(item.get("published_at", "")) < _parse_dt(existing.get("published_at", "")):
                existing["published_at"] = item["published_at"]
            # Upgrade previously 280-char-truncated YouTube snippets when fuller chapters arrive.
            elif (
                str(existing.get("source", "")).lower().startswith("youtube")
                and len(str(item.get("snippet") or "")) > len(str(existing.get("snippet") or "")) + 20
            ):
                existing["snippet"] = item["snippet"]
                existing["_snippet"] = item.get("_snippet", item["snippet"])
                existing["other_links"] = [
                    u for u in item.get("other_links", [])
                ] or existing.get("other_links", [])
        else:
            retained[item_id] = item
            # Official alerts get deterministic scores; never waste LLM budget on them.
            if item.get("category") != "alerts":
                new_for_llm.append(item)

    all_items = sort_items_ranked(list(retained.values()), now=ref_now)
    new_for_llm.sort(key=lambda x: (x["score"], x["published_at"]), reverse=True)
    return all_items, new_for_llm
