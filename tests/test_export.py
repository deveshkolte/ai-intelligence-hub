import json

from pipeline.collect import SourceHealth
from pipeline.export import export_feed, sanitize_item


def test_sanitize_item_strips_private_keys_and_unsafe_links():
    raw = {
        "id": "abc",
        "title": "Test",
        "url": "https://example.com/a",
        "source": "OpenAI",
        "other_links": ["https://good.com", "javascript:evil()"],
        "category": "invalid-cat",
        "published_at": "2026-12-26T00:00:00Z",
        "score": 5,
        "_snippet": "internal",
    }
    clean = sanitize_item(raw)
    assert clean is not None
    assert "_snippet" not in clean
    assert clean["other_links"] == ["https://good.com"]
    assert clean["category"] == "tools"


def test_export_feed_preserves_previous_on_mass_failure(tmp_path):
    out = tmp_path / "feed.json"
    old = {"schema": 1, "generated_at": "old", "health": [], "items": [{"id": "keep"}]}
    out.write_text(json.dumps(old), encoding="utf-8")

    health = [SourceHealth("A", False, "timeout"), SourceHealth("B", False, "500"), SourceHealth("C", True)]
    wrote, _ = export_feed(out, [], health, min_ok_ratio=0.5)
    assert wrote is False
    assert json.loads(out.read_text())["items"] == [{"id": "keep"}]


def test_export_feed_matches_schema_v1_contract(tmp_path):
    out = tmp_path / "feed.json"
    item = {
        "id": "deadbeef",
        "title": "Model Release",
        "url": "https://example.com/model",
        "source": "OpenAI News",
        "other_links": [],
        "category": "models",
        "published_at": "2026-12-26T12:00:00Z",
        "score": 8,
        "ai_score": 9.0,
        "summary": "[AI summary] Released.",
        "why_it_matters": "Faster inference.",
        "term": "MoE: Mixture of Experts",
    }
    wrote, _ = export_feed(out, [item], [SourceHealth("OpenAI News", True, None)])
    assert wrote is True
    data = json.loads(out.read_text())
    assert set(data.keys()) == {"schema", "generated_at", "health", "items"}
    assert data["schema"] == 1
    assert set(data["health"][0].keys()) == {"source", "ok", "error", "status", "item_count", "newest_at"}
    assert set(data["items"][0].keys()) == {
        "id",
        "title",
        "url",
        "source",
        "other_links",
        "category",
        "published_at",
        "score",
        "ai_score",
        "summary",
        "why_it_matters",
        "term",
        "snippet",
        "source_weight",
    }
