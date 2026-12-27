from datetime import datetime, timezone

from pipeline.collect import RawItem
from pipeline.process import dedupe_and_score, titles_are_similar


def test_jaccard_dedupe_catches_reordered_headlines():
    assert titles_are_similar(
        "Claude Opus 5.6 delivers SOTA coding benchmark results",
        "SOTA coding benchmark results from Claude Opus 5.6",
    )
    assert not titles_are_similar(
        "OpenAI launches new voice mode for mobile",
        "Anthropic publishes mechanistic interpretability paper",
    )


def test_dedupe_merges_reordered_cross_source_stories():
    ts = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    raw = [
        RawItem(
            "Claude Opus 5.6 delivers SOTA coding benchmark results",
            "https://news-a.com/opus",
            "Source A",
            "a",
            "models",
            4,
            ts,
            "first summary",
        ),
        RawItem(
            "SOTA coding benchmark results from Claude Opus 5.6",
            "https://news-b.com/claude-opus",
            "Source B",
            "b",
            "models",
            5,
            ts,
            "second summary",
        ),
    ]
    items = dedupe_and_score(raw, ["claude", "opus"], now=datetime.now(timezone.utc))
    assert len(items) == 1
    assert "https://news-b.com/claude-opus" in items[0]["other_links"]
