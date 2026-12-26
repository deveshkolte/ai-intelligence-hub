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
