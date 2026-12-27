"""CLI entrypoint for the AI Intelligence Hub pipeline."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

from .collect import collect_all
from .export import export_feed, write_json_atomic
from .process import dedupe_and_score, merge_with_cache, select_diverse_candidates
from .summarize import PROMPT_VERSION, score_and_enrich


def _load_yaml(path: Path) -> dict[str, Any]:
    with path.open("r", encoding="utf-8") as fh:
        return yaml.safe_load(fh) or {}


def _load_json(path: Path, default: Any) -> Any:
    if not path.exists():
        return default
    try:
        with path.open("r", encoding="utf-8") as fh:
            return json.load(fh)
    except (json.JSONDecodeError, OSError):
        return default


def _is_legacy_hash_alert(item: dict[str, Any]) -> bool:
    title = (item.get("title") or "").lower()
    snippet = (item.get("snippet") or item.get("_snippet") or "").lower()
    return (
        "changed — check for model shutdowns" in title
        or "page content hash changed" in snippet
    )


def _load_daily_budget(state: dict[str, Any], today_utc: str) -> int:
    rec = state.get("llm_budget") or {}
    if isinstance(rec, dict) and rec.get("date") == today_utc:
        return max(0, int(rec.get("used", 0)))
    return 0


def main() -> int:
    parser = argparse.ArgumentParser(description="Run AI Intelligence Hub pipeline")
    parser.add_argument("--config", type=Path, default=Path("pipeline/config.yaml"))
    parser.add_argument("--sources", type=Path, default=Path("pipeline/sources.yaml"))
    parser.add_argument("--state-dir", type=Path, default=Path("data"))
    parser.add_argument("--output", type=Path, default=Path("data/feed.json"))
    parser.add_argument("--dry-run", action="store_true", help="Skip LLM calls")
    args = parser.parse_args()

    cfg = _load_yaml(args.config)
    sources_cfg = _load_yaml(args.sources)
    sources = sources_cfg.get("sources", [])

    state_file = args.state_dir / "state.json"
    today_utc = datetime.now(timezone.utc).strftime("%Y-%m-%d")
    state = _load_json(state_file, {"items": [], "page_hashes": {}, "prompt_version": PROMPT_VERSION})
    if state.get("prompt_version") != PROMPT_VERSION:
        # Prompt changed: re-triage fresh items under the updated rubric.
        cached_items = []
    else:
        cached_items = [it for it in state.get("items", []) if not _is_legacy_hash_alert(it)]
    prev_hashes = state.get("page_hashes", {})
    budget_used_today = _load_daily_budget(state, today_utc)

    raw_items, health, new_hashes = collect_all(
        sources, cfg.get("http", {}), page_hashes=prev_hashes
    )
    fresh = dedupe_and_score(raw_items, cfg.get("keywords", []))
    retention_cfg = cfg.get("retention", {})
    all_items, new_for_llm = merge_with_cache(
        fresh,
        cached_items,
        retention_days=int(retention_cfg.get("days", 30)),
    )

    max_reqs = int(cfg.get("budget", {}).get("max_requests", 80))
    llm_stats = {"requests_used": budget_used_today, "requests_cap": max_reqs, "scored": 0, "enriched": 0}
    if not args.dry_run and new_for_llm and budget_used_today < max_reqs:
        budget_cfg = cfg.get("budget", {})
        llm_candidates = select_diverse_candidates(
            new_for_llm,
            limit=int(budget_cfg.get("top_score_limit", 30)),
            per_source_cap=int(budget_cfg.get("per_source_cap", 5)),
        )
        llm_stats = score_and_enrich(
            llm_candidates,
            cfg.get("ai", {}),
            budget_cfg,
            already_used=budget_used_today,
        )
        all_items.sort(
            key=lambda x: (
                x["ai_score"] if x.get("ai_score") is not None else -1,
                x.get("score", 0),
                x.get("published_at", ""),
            ),
            reverse=True,
        )

    wrote, payload = export_feed(
        args.output,
        all_items,
        health,
        min_ok_ratio=float(retention_cfg.get("min_source_ok_ratio", 0.5)),
    )
    write_json_atomic(
        state_file,
        {
            "prompt_version": PROMPT_VERSION,
            "llm_budget": {"date": today_utc, "used": int(llm_stats["requests_used"])},
            "items": payload["items"],
            "page_hashes": new_hashes,
        },
    )

    ok_count = sum(1 for h in health if h.ok)
    print(f"Sources: {ok_count}/{len(health)} ok")
    for h in health:
        if not h.ok:
            print(f"  FAIL {h.source}: {h.error}")
    print(f"Collected: {len(raw_items)} raw -> {len(fresh)} unique -> {len(new_for_llm)} new")
    print(f"LLM: {llm_stats['scored']} scored, {llm_stats['enriched']} enriched ({llm_stats['requests_used']}/{llm_stats['requests_cap']} reqs)")
    print(f"Feed: {'wrote' if wrote else 'preserved previous'} {args.output} ({len(payload['items'])} items)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
