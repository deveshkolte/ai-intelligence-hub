from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

from pipeline.collect import RawItem, _collect_follow_builders_x, _evaluate_source_health


def test_follow_builders_x_includes_preview_dedupes_and_filters_stale():
    now = datetime.now(timezone.utc)
    fresh_ts = now.isoformat().replace("+00:00", "Z")
    stale_ts = (now - timedelta(hours=72)).isoformat().replace("+00:00", "Z")

    payload = {
        "generatedAt": fresh_ts,
        "x": [
            {
                "name": "Swyx",
                "handle": "swyx",
                "tweets": [
                    {"id": "111", "text": "<b>New eval insight</b> on coding agents", "createdAt": fresh_ts},
                    {"id": "111", "text": "DUPLICATE", "createdAt": fresh_ts},
                    {"id": "222", "text": "OLD TWEET", "createdAt": stale_ts},
                ],
            }
        ],
    }
    resp = MagicMock()
    resp.status_code = 200
    resp.json.return_value = payload
    resp.raise_for_status = MagicMock()

    session = MagicMock()
    session.get.return_value = resp

    items = _collect_follow_builders_x(
        session,
        {"id": "fb-x", "name": "Follow Builders", "url": "https://example.com/feed.json", "category": "people", "max_age_hours": 48},
        {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0},
    )
    assert len(items) == 1
    assert items[0].url == "https://x.com/swyx/status/111"
    assert items[0].title.startswith("@swyx: New eval insight")
    assert "<b>" not in items[0].snippet
    assert "coding agents" in items[0].snippet


def test_merge_with_cache_upgrades_link_only_placeholder():
    from pipeline.process import merge_with_cache
    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    cached = [
        {
            "id": "x1",
            "title": "X post by Guillermo Rauch (@rauchg)",
            "url": "https://x.com/rauchg/status/1",
            "score": 4,
            "published_at": now_iso,
            "other_links": [],
            "snippet": "Link-only reference from follow-builders (raw post text omitted).",
        }
    ]
    fresh = [
        {
            "id": "x1",
            "title": "@rauchg: Shipping faster agents today",
            "url": "https://x.com/rauchg/status/1",
            "score": 4,
            "published_at": now_iso,
            "other_links": [],
            "snippet": "Shipping faster agents today with better evals.",
            "_snippet": "Shipping faster agents today with better evals.",
        }
    ]
    all_items, _ = merge_with_cache(fresh, cached)
    assert all_items[0]["title"] == "@rauchg: Shipping faster agents today"
    assert "raw post text omitted" not in all_items[0]["snippet"]


def test_evaluate_source_health_marks_stale():
    old_ts = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat().replace("+00:00", "Z")
    h_empty = _evaluate_source_health("Slow Blog", [], {"type": "rss", "max_age_days": 7})
    assert h_empty.status == "STALE"
    h_old = _evaluate_source_health(
        "Old Feed",
        [RawItem("T", "https://a.com", "Old Feed", "old", "tools", 3, old_ts)],
        {"type": "rss", "max_age_days": 7},
    )
    assert h_old.status == "STALE"
    assert h_old.item_count == 1
    assert h_old.newest_at == old_ts
