"""Schema v1 feed exporter with atomic writes and mass-failure protection."""

from __future__ import annotations

import json
import os
import tempfile
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

from .collect import ALLOWED_CATEGORIES, SourceHealth
from .summarize import sanitize_term
from .url_utils import is_safe_http_url

SCHEMA_VERSION = 1


def sanitize_item(item: dict[str, Any]) -> dict[str, Any] | None:
    """Return a clean Schema v1 item dict, or None if its URL is invalid."""
    url = item.get("url", "")
    if not is_safe_http_url(url):
        return None
    category = item.get("category", "tools")
    if category not in ALLOWED_CATEGORIES:
        category = "tools"
    other_links = [u for u in item.get("other_links", []) if is_safe_http_url(u)]
    raw_snippet = item.get("snippet") or item.get("_snippet")
    snippet = str(raw_snippet).strip()[:600] if raw_snippet else None
    raw_weight = item.get("_weight", item.get("source_weight", 3))
    try:
        source_weight = max(1, min(5, int(raw_weight)))
    except (TypeError, ValueError):
        source_weight = 3
    return {
        "id": str(item["id"]),
        "title": str(item["title"]),
        "url": url,
        "source": str(item["source"]),
        "other_links": other_links,
        "category": category,
        "published_at": str(item["published_at"]),
        "score": int(item.get("score", 0)),
        "ai_score": item.get("ai_score"),
        "summary": item.get("summary"),
        "why_it_matters": item.get("why_it_matters"),
        "term": sanitize_term(item.get("term")),
        "snippet": snippet,
        "source_weight": source_weight,
    }


def build_feed(
    items: list[dict[str, Any]],
    health: list[SourceHealth],
    *,
    generated_at: str | None = None,
) -> dict[str, Any]:
    clean_items = []
    for item in items:
        sanitized = sanitize_item(item)
        if sanitized is not None:
            clean_items.append(sanitized)
    return {
        "schema": SCHEMA_VERSION,
        "generated_at": generated_at
        or datetime.now(timezone.utc).isoformat().replace("+00:00", "Z"),
        "health": [h.to_dict() for h in health],
        "items": clean_items,
    }


def should_preserve_previous(
    health: list[SourceHealth],
    *,
    min_ok_ratio: float = 0.5,
) -> bool:
    if not health:
        return True
    ok_count = sum(1 for h in health if h.ok)
    return (ok_count / len(health)) < min_ok_ratio


def write_json_atomic(path: Path, data: dict[str, Any]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(dir=str(path.parent), suffix=".tmp")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as fh:
            json.dump(data, fh, ensure_ascii=False, indent=2)
            fh.write("\n")
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def export_feed(
    output_path: Path,
    items: list[dict[str, Any]],
    health: list[SourceHealth],
    *,
    min_ok_ratio: float = 0.5,
    generated_at: str | None = None,
) -> tuple[bool, dict[str, Any]]:
    """Write feed.json unless most sources failed and a previous feed exists.

    Returns (wrote_new_feed, payload).
    """
    payload = build_feed(items, health, generated_at=generated_at)
    if should_preserve_previous(health, min_ok_ratio=min_ok_ratio) and output_path.exists():
        return False, payload
    write_json_atomic(output_path, payload)
    return True, payload
