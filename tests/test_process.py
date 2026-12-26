from datetime import datetime, timedelta, timezone

from pipeline.collect import RawItem, parse_timestamp
from pipeline.process import (
    compute_prefilter_score,
    dedupe_and_score,
    merge_with_cache,
    select_diverse_candidates,
)


def test_prefilter_score_formula():
    now = datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)
    pub = (now - timedelta(hours=13)).isoformat().replace("+00:00", "Z")
    # weight=5 + kw=2 + 2*extra(1)=2 - floor(13/6)=2 => 7
    assert (
        compute_prefilter_score(
            weight=5, keyword_matches=2, extra_sources=1, published_at=pub, now=now
        )
        == 7
    )


def test_dedupe_merges_cross_source_and_boosts_score():
    now = datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)
    ts = now.isoformat().replace("+00:00", "Z")
    raw = [
        RawItem("New LLM release", "https://example.com/post/?utm_source=hn", "HN", "hn", "models", 3, ts, "open source"),
        RawItem("New LLM release", "https://example.com/post", "OpenAI", "oa", "models", 5, ts, "longer snippet"),
    ]
    items = dedupe_and_score(raw, ["llm", "open source"], now=now)
    assert len(items) == 1
    assert items[0]["url"] == "https://example.com/post"
    # weight max(5) + kw(2) + 2*extra(1) - 0 = 9
    assert items[0]["score"] == 9


def test_merge_with_cache_retains_30_days_and_skips_seen():
    now = datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)
    fresh = [
        {"id": "a", "url": "https://a.com", "score": 5, "published_at": now.isoformat().replace("+00:00", "Z"), "other_links": []},
        {"id": "b", "url": "https://b.com", "score": 4, "published_at": now.isoformat().replace("+00:00", "Z"), "other_links": []},
    ]
    cached = [
        {"id": "a", "url": "https://a.com", "score": 3, "ai_score": 8, "summary": "cached", "published_at": now.isoformat().replace("+00:00", "Z"), "other_links": []},
        {"id": "old", "url": "https://old.com", "score": 9, "published_at": (now - timedelta(days=31)).isoformat().replace("+00:00", "Z"), "other_links": []},
    ]
    all_items, new_items = merge_with_cache(fresh, cached, retention_days=30, now=now)
    assert {i["id"] for i in all_items} == {"a", "b"}
    assert [i["id"] for i in new_items] == ["b"]
    a_item = next(i for i in all_items if i["id"] == "a")
    assert a_item["summary"] == "cached"
    assert a_item["score"] == 5


def test_age_penalty_is_capped():
    now = datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)
    pub = (now - timedelta(days=10)).isoformat().replace("+00:00", "Z")
    # Without cap this would be 5 - 40 = -35; capped at 8 => -3
    assert (
        compute_prefilter_score(
            weight=5, keyword_matches=0, extra_sources=0, published_at=pub, now=now
        )
        == -3
    )


def test_select_diverse_candidates_caps_single_source():
    items = (
        [{"id": f"hn-{i}", "source": "HN", "score": 10 - i} for i in range(10)]
        + [{"id": f"oa-{i}", "source": "OpenAI", "score": 5 - i} for i in range(3)]
        + [{"id": f"dm-{i}", "source": "DeepMind", "score": 4 - i} for i in range(3)]
    )
    picked = select_diverse_candidates(items, limit=6, per_source_cap=2)
    sources = [p["source"] for p in picked]
    assert sources.count("HN") == 2
    assert sources.count("OpenAI") == 2
    assert sources.count("DeepMind") == 2
    assert len(picked) == 6


def test_parse_timestamp_handles_iso_rfc2822_and_epoch():
    assert parse_timestamp("2026-12-26T12:00:00Z") == "2026-12-26T12:00:00Z"
    assert parse_timestamp("Sat, 26 Dec 2026 12:00:00 GMT") == "2026-12-26T12:00:00Z"
    assert parse_timestamp(0) == "1970-01-01T00:00:00Z"
    assert parse_timestamp("not-a-date").endswith("Z")
