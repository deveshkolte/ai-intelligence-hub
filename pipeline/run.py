"""CLI entrypoint for the AI Intelligence Hub pipeline."""

from __future__ import annotations

import argparse
import json
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import yaml

from .collect import (
    clean_bilingual_status,
    clean_follow_builders_text,
    clean_rss_boilerplate,
    collect_all,
    extract_youtube_knowledge,
    is_minor_status_incident,
    is_mostly_english,
    is_prerelease_tag,
    is_yt_promo_url,
)
from .export import export_feed, write_json_atomic
from .process import dedupe_and_score, merge_with_cache, normalize_release_title, select_diverse_candidates, sort_items_ranked
from .summarize import PROMPT_VERSION, sanitize_term, score_and_enrich
from .url_utils import strip_html

DEPRECATION_PARSER_VERSION = 2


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


_OFFICIAL_ALERT_SOURCES = frozenset(
    {
        "Groq Deprecations",
        "OpenAI Deprecations",
        "Anthropic Deprecations",
        "Gemini Deprecations",
        "OpenAI Status",
        "Claude / Anthropic Status",
        "OpenRouter Status",
        "SpaceXAI / Grok Status",
        "Fireworks AI Status",
        "DeepSeek Status",
        "GitHub Status",
    }
)


def _sanitize_cached_alerts(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Drop legacy hash alerts and fix items mis-tagged as 'alerts' by old LLM prompts."""
    cleaned: list[dict[str, Any]] = []
    for it in items:
        if _is_legacy_hash_alert(it):
            continue
        if it.get("category") == "alerts" and it.get("source") not in _OFFICIAL_ALERT_SOURCES:
            it["category"] = "tools"
        cleaned.append(it)
    return cleaned


def _load_daily_budget(state: dict[str, Any], today_utc: str) -> tuple[int, dict[str, int]]:
    rec = state.get("llm_budget") or {}
    if isinstance(rec, dict) and rec.get("date") == today_utc:
        used = max(0, int(rec.get("used", 0)))
        raw_by = rec.get("by_provider")
        by_provider: dict[str, int] = {}
        if isinstance(raw_by, dict):
            by_provider = {str(k): max(0, int(v)) for k, v in raw_by.items()}
        elif used > 0:
            # Backward compatibility: attribute legacy single-counter usage to primary (groq).
            by_provider = {"groq": used}
        return used, by_provider
    return 0, {}


def _prune_stale_forum_noise(items: list[dict[str, Any]], sources: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Apply enabled-source, entity, boilerplate, keyword, alert-dedupe, and YT hygiene to cache."""
    rules_by_name: dict[str, tuple[list[str], list[str]]] = {}
    weights_by_name: dict[str, int] = {}
    enabled_names: set[str] = set()
    for src in sources:
        sname = src.get("name", "")
        if src.get("enabled", True):
            enabled_names.add(sname)
        weights_by_name[sname] = int(src.get("weight", 3))
        kw = [str(k).lower() for k in (src.get("keywords") or [])]
        ex = [str(k).lower() for k in (src.get("exclude_keywords") or [])]
        if kw or ex:
            rules_by_name[sname] = (kw, ex)

    now_dt = datetime.now(timezone.utc)
    now_iso = now_dt.isoformat().replace("+00:00", "Z")
    seen_alert_keys: set[tuple[str, str]] = set()
    kept: list[dict[str, Any]] = []
    for it in items:
        src_name = str(it.get("source") or "")
        # Drop ghost items from sources that are currently disabled in sources.yaml.
        if enabled_names and src_name not in enabled_names:
            continue
        # Decode lingering HTML entities across title and snippet.
        if it.get("title"):
            it["title"] = strip_html(str(it["title"]))
        if it.get("snippet") and not src_name.lower().startswith("youtube"):
            it["snippet"] = clean_rss_boilerplate(strip_html(str(it["snippet"])), src_name) or None
            it["_snippet"] = it["snippet"] or ""
        # Clamp legacy future-dated cached items (e.g. AllenAI 2026-12-31).
        pub = str(it.get("published_at") or "")
        if pub:
            try:
                dt = datetime.fromisoformat(pub.replace("Z", "+00:00"))
                if dt.tzinfo is None:
                    dt = dt.replace(tzinfo=timezone.utc)
                if dt > now_dt:
                    it["published_at"] = now_iso
            except ValueError:
                pass
        # Clean bilingual status items (e.g. DeepSeek Chinese + English parens).
        if src_name in _OFFICIAL_ALERT_SOURCES:
            it["title"] = clean_bilingual_status(str(it.get("title") or ""))
            if it.get("snippet"):
                it["snippet"] = clean_bilingual_status(str(it["snippet"]))
        # Drop cached legacy pre-?aih_dep= deprecation rows so they don't duplicate.
        if "deprecat" in src_name.lower() and "aih_dep=" not in str(it.get("url") or ""):
            continue
        # Clean Follow Builders (X Links) cached t.co URLs and drop off-topic/short memes.
        if src_name == "Follow Builders (X Links)":
            cleaned_t = clean_follow_builders_text(str(it.get("title") or ""))
            cleaned_s = clean_follow_builders_text(str(it.get("snippet") or ""))
            body_no_handle = cleaned_t.split(":", 1)[1].strip() if ":" in cleaned_t else cleaned_t
            if len(body_no_handle) < 24:
                continue
            it["title"] = cleaned_t
            it["snippet"] = cleaned_s or None
        # Drop cached non-English CJK items (after DeepSeek English extraction above).
        if not is_mostly_english(f"{it.get('title', '')} {it.get('snippet', '')}"):
            continue
        # Refresh source_weight from current pyramid config.
        if src_name in weights_by_name:
            it["source_weight"] = weights_by_name[src_name]
            it["_weight"] = weights_by_name[src_name]
        # Drop cached prerelease/nightly GitHub releases and minor support-desk status blips.
        if "releases" in src_name.lower() and is_prerelease_tag(str(it.get("title") or "")):
            continue
        if src_name in _OFFICIAL_ALERT_SOURCES and is_minor_status_incident(
            str(it.get("title") or ""), str(it.get("snippet") or "")
        ):
            continue
        # Dedupe exact duplicate alert titles (e.g. 5x Fireworks Qwen4 Max outages)
        # and normalize stray spaces before commas from deprecation HTML tables.
        if it.get("category") == "alerts":
            import re as _re
            clean_at = _re.sub(r"\s+,", ",", str(it.get("title") or ""))
            it["title"] = clean_at
            if it.get("snippet"):
                it["snippet"] = _re.sub(r"\s+,", ",", str(it["snippet"]))
                it["_snippet"] = it["snippet"]
            norm_t = _re.sub(r"[^a-z0-9]+", " ", clean_at.lower()).strip()
            akey = (src_name.lower(), norm_t)
            if akey in seen_alert_keys:
                continue
            seen_alert_keys.add(akey)
            it["ai_score"] = 9.0 if "deprecat" in src_name.lower() else 7.0
        # Sanitize legacy malformed/non-AI terms so Daily Concept quiz stays clean.
        it["term"] = sanitize_term(it.get("term"))
        # Retro-cap cached YouTube clickbait scores at 7.0 and strip legacy promo links/text.
        if src_name.lower().startswith("youtube"):
            if it.get("ai_score") is not None and float(it["ai_score"]) > 7.0:
                it["ai_score"] = 7.0
            if isinstance(it.get("other_links"), list):
                it["other_links"] = [u for u in it["other_links"] if not is_yt_promo_url(str(u))]
            raw_sn = str(it.get("snippet") or "")
            if raw_sn:
                cleaned_sn, _ = extract_youtube_knowledge(raw_sn.replace(" | ", "\n"))
                it["snippet"] = cleaned_sn or raw_sn
                it["_snippet"] = it["snippet"]
        # Retro-cap cached commentary podcasts at 7.5.
        if any(p in src_name.lower() for p in ("ai daily brief", "hard fork", "dwarkesh", "lex fridman", "machine learning street talk")):
            if it.get("ai_score") is not None and float(it["ai_score"]) > 7.5:
                it["ai_score"] = 7.5
        # Upgrade lingering HF Trending Models stub snippets in cache.
        if src_name == "Hugging Face Trending Models":
            old_sn = str(it.get("snippet") or "")
            if old_sn.startswith("Task:"):
                it["title"] = str(it.get("title") or "").replace("Trending model:", "Trending open-weight model:")
                it["snippet"] = old_sn.replace("Task:", "Open-weight").replace(". Likes:", " model trending on Hugging Face (").replace(", downloads:", " likes ·").rstrip(".") + " downloads)."
                it["_snippet"] = it["snippet"]
        # Prefix legacy bare build tags like "b13734" or "foundry-sdk-v1.2.3" in cached items.
        if it.get("title") and src_name:
            it["title"] = normalize_release_title(str(it["title"]), src_name)
        rules = rules_by_name.get(src_name)
        if rules and ("forum" in src_name.lower() or src_name == "Follow Builders (X Links)"):
            kw, ex = rules
            hay = f"{it.get('title', '')} {it.get('snippet', '')}".lower()
            if ex and any(bad in hay for bad in ex):
                continue
            if kw and not any(good in hay for good in kw):
                continue
        kept.append(it)
    return kept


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
        cached_items = _prune_stale_forum_noise(
            _sanitize_cached_alerts(state.get("items", [])),
            sources,
        )
    # Reset deprecation baseline cleanly once when parser format changes.
    if state.get("deprecation_parser_version") != DEPRECATION_PARSER_VERSION:
        prev_hashes = {}
    else:
        prev_hashes = state.get("page_hashes", {})
    budget_used_today, budget_by_provider = _load_daily_budget(state, today_utc)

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

    budget_cfg = cfg.get("budget", {})
    max_reqs = int(budget_cfg.get("max_requests", 120))
    llm_stats: dict[str, Any] = {
        "requests_used": budget_used_today,
        "requests_cap": max_reqs,
        "by_provider": dict(budget_by_provider),
        "scored": 0,
        "enriched": 0,
    }
    if not args.dry_run and new_for_llm and budget_used_today < max_reqs:
        llm_candidates = select_diverse_candidates(
            new_for_llm,
            limit=int(budget_cfg.get("top_score_limit", 30)),
            per_source_cap=int(budget_cfg.get("per_source_cap", 3)),
            release_source_cap=int(budget_cfg.get("release_source_cap", 1)),
        )
        llm_stats = score_and_enrich(
            llm_candidates,
            cfg.get("ai", {}),
            budget_cfg,
            already_used=budget_used_today,
            already_used_by_provider=budget_by_provider,
        )
        all_items = sort_items_ranked(all_items)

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
            "deprecation_parser_version": DEPRECATION_PARSER_VERSION,
            "llm_budget": {
                "date": today_utc,
                "used": int(llm_stats["requests_used"]),
                "by_provider": llm_stats.get("by_provider", {}),
            },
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
    print(
        f"LLM: {llm_stats['scored']} scored, {llm_stats['enriched']} enriched "
        f"({llm_stats['requests_used']}/{llm_stats['requests_cap']} reqs, "
        f"by_provider={llm_stats.get('by_provider', {})})"
    )
    print(f"Feed: {'wrote' if wrote else 'preserved previous'} {args.output} ({len(payload['items'])} items)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
