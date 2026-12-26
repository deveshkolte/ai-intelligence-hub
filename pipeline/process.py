"""Deduplication, cross-source merging, prefilter scoring, and retention."""

from __future__ import annotations

import math
from datetime import datetime, timedelta, timezone
from typing import Any

from .collect import RawItem
from .url_utils import canonicalize_url, is_safe_http_url, item_id_from_url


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
    per_source_cap: int = 5,
) -> list[dict[str, Any]]:
    """Select top items while capping any single source so feeds stay balanced."""
    selected: list[dict[str, Any]] = []
    overflow: list[dict[str, Any]] = []
    counts: dict[str, int] = {}

    for item in items:
        if len(selected) >= limit:
            break
        src = item.get("source", "unknown")
        if counts.get(src, 0) < per_source_cap:
            selected.append(item)
            counts[src] = counts.get(src, 0) + 1
        else:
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
    sources_seen: dict[str, set[str]] = {}

    for raw in raw_items:
        if not is_safe_http_url(raw.url):
            continue
        canonical = canonicalize_url(raw.url)
        item_id = item_id_from_url(canonical)
        safe_other = [u for u in raw.other_links if is_safe_http_url(u)]

        if item_id not in by_id:
            sources_seen[item_id] = {raw.source}
            by_id[item_id] = {
                "id": item_id,
                "title": raw.title.strip(),
                "url": canonical,
                "source": raw.source,
                "other_links": list(dict.fromkeys(safe_other)),
                "category": raw.category,
                "published_at": raw.published_at,
                "score": 0,
                "ai_score": None,
                "summary": None,
                "why_it_matters": None,
                "term": None,
                "snippet": raw.snippet.strip()[:280] or None,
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
                existing["snippet"] = existing["_snippet"][:280] or None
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
        else:
            retained[item_id] = item
            new_for_llm.append(item)

    all_items = sorted(
        retained.values(),
        key=lambda x: (
            x["ai_score"] if x.get("ai_score") is not None else -1,
            x.get("score", 0),
            x.get("published_at", ""),
        ),
        reverse=True,
    )
    new_for_llm.sort(key=lambda x: (x["score"], x["published_at"]), reverse=True)
    return all_items, new_for_llm
