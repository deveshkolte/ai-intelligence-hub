"""Tests for all 8 collector hygiene & budget fixes."""

from pipeline.collect import (
    RawItem,
    clean_bilingual_status,
    clean_follow_builders_text,
    clean_rss_boilerplate,
    extract_youtube_knowledge,
)
from pipeline.process import dedupe_and_score, merge_with_cache, normalize_release_title
from pipeline.run import _prune_stale_forum_noise
from pipeline.url_utils import strip_html


def test_strip_html_decodes_entities_and_double_encoding():
    assert strip_html("It&#8217;s a &amp; test&#160;—&nbsp;&amp;#x27;ok&amp;#x27;") == "It’s a & test — 'ok'"


def test_clean_bilingual_status_extracts_english():
    assert clean_bilingual_status("DeepSeek API 部分中断（DeepSeek API Partially Unavailable）") == (
        "DeepSeek API Partially Unavailable"
    )
    assert clean_bilingual_status("Elevated errors across APIs") == "Elevated errors across APIs"


def test_clean_rss_boilerplate_removes_junk():
    assert clean_rss_boilerplate("Comments", "Lobsters (AI)") == ""
    assert clean_rss_boilerplate("General Science", "Google Research") == ""
    assert clean_rss_boilerplate(
        "Real summary here. The post Foo Bar appeared first on MarkTechPost.",
        "MarkTechPost",
    ) == "Real summary here."
    assert clean_rss_boilerplate(
        "Real summary. The post Meet Orion appeared first on",
        "MarkTechPost",
    ) == "Real summary."


def test_podcast_scores_capped_at_7_5():
    from pipeline.summarize import _apply_validated_score

    it = {"title": "Claude Opus 5.6 recap", "source": "The AI Daily Brief", "category": "models"}
    _apply_validated_score(it, (10.0, "models"), "snippet")
    assert it["ai_score"] == 7.5


def test_clean_follow_builders_strips_tco():
    assert clean_follow_builders_text("Cool launch https://t.co/abc123") == "Cool launch"
    assert clean_follow_builders_text("https://t.co/mW6XdffqHk") == ""


def test_youtube_promo_catches_sponsored_and_bare_cloudroom():
    raw = (
        "Sponsored by Acme Cloud\n"
        "Brought to you by SponsorX\n"
        "Cloudroom: https://cloudroom.dev/try/demo\n"
        "Real video explanation about reasoning models."
    )
    snip, links = extract_youtube_knowledge(raw)
    assert "Acme" not in snip
    assert "SponsorX" not in snip
    assert "Cloudroom" not in snip
    assert "Real video explanation" in snip
    assert links == []


def test_alerts_get_deterministic_scores_skip_llm_and_dedupe_exact_titles():
    raw = [
        RawItem(
            title="Service Degradation for Qwen4 Max",
            url="https://status.fireworks.ai/incidents/1",
            source="Fireworks AI Status",
            source_id="fireworks-status",
            category="alerts",
            weight=3,
            published_at="2026-12-29T00:00:00Z",
        ),
        RawItem(
            title="Service Degradation for Qwen4 Max",
            url="https://status.fireworks.ai/incidents/2",
            source="Fireworks AI Status",
            source_id="fireworks-status",
            category="alerts",
            weight=3,
            published_at="2026-12-29T01:00:00Z",
        ),
        RawItem(
            title="tts-1 (retires in 8d · Jan 6, 2027)",
            url="https://platform.openai.com/docs/deprecations?aih_dep=111",
            source="OpenAI Deprecations",
            source_id="openai-deprecations",
            category="alerts",
            weight=5,
            published_at="2026-12-29T00:00:00Z",
        ),
        RawItem(
            title="tts-1-hd (retires in 8d · Jan 6, 2027)",
            url="https://platform.openai.com/docs/deprecations?aih_dep=222",
            source="OpenAI Deprecations",
            source_id="openai-deprecations",
            category="alerts",
            weight=5,
            published_at="2026-12-29T00:00:00Z",
        ),
    ]
    items = dedupe_and_score(raw, [])
    assert len(items) == 3
    by_title = {it["title"]: it for it in items}
    assert by_title["Service Degradation for Qwen4 Max"]["ai_score"] == 7.0
    assert by_title["tts-1 (retires in 8d · Jan 6, 2027)"]["ai_score"] == 9.0
    _, new_for_llm = merge_with_cache(items, [])
    assert new_for_llm == []


def test_normalize_release_title_prefixes_ugly_sdk_and_pin_tags():
    assert normalize_release_title("foundry-sdk-v1.2.3", "Anthropic TS SDK Releases") == (
        "Anthropic TS SDK Releases foundry-sdk-v1.2.3"
    )
    assert normalize_release_title("langchain-core==1.9.7", "LangChain Releases") == (
        "LangChain Releases langchain-core==1.9.7"
    )
    assert normalize_release_title("Patch release v5.27.1", "HF Transformers Releases") == (
        "HF Transformers Releases Patch release v5.27.1"
    )


def test_prune_drops_disabled_sources_legacy_deprecations_and_exact_alert_dupes():
    sources = [
        {"name": "OpenAI Deprecations", "weight": 5, "enabled": True},
        {"name": "Fireworks AI Status", "weight": 3, "enabled": True},
        {"name": "DeepSeek Status", "weight": 4, "enabled": True},
        {"name": "Follow Builders (X Links)", "weight": 3, "enabled": True, "keywords": ["ai", "llm"]},
        {"name": "Old Ghost Source", "weight": 3, "enabled": False},
    ]
    cached = [
        {"source": "Old Ghost Source", "title": "Should vanish", "url": "https://a.com/1", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "OpenAI Deprecations", "title": "tts-1 old", "url": "https://platform.openai.com/docs/deprecations", "category": "alerts", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "OpenAI Deprecations", "title": "tts-1 new", "url": "https://platform.openai.com/docs/deprecations?aih_dep=abc", "category": "alerts", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "Fireworks AI Status", "title": "Service Degradation for Qwen4 Max", "url": "https://f.ai/1", "category": "alerts", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "Fireworks AI Status", "title": "Service Degradation for Qwen4 Max", "url": "https://f.ai/2", "category": "alerts", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "DeepSeek Status", "title": "DeepSeek API 部分中断（DeepSeek API Partially Unavailable）", "url": "https://ds.ai/1", "category": "alerts", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "Follow Builders (X Links)", "title": "@swyx: seeking 200m to buy a hotel https://t.co/abc", "snippet": "hotel joke", "url": "https://x.com/swyx/status/1", "published_at": "2026-12-29T00:00:00Z"},
        {"source": "Follow Builders (X Links)", "title": "@swyx: Great new AI benchmark released today https://t.co/xyz", "snippet": "Great new AI benchmark released today", "url": "https://x.com/swyx/status/2", "published_at": "2026-12-29T00:00:00Z"},
    ]
    kept = _prune_stale_forum_noise(cached, sources)
    titles = [it["title"] for it in kept]
    assert "Should vanish" not in titles
    assert "tts-1 old" not in titles
    assert "tts-1 new" in titles
    assert titles.count("Service Degradation for Qwen4 Max") == 1
    assert "DeepSeek API Partially Unavailable" in titles
    assert all("hotel" not in t for t in titles)
    assert any("AI benchmark" in t and "t.co" not in t for t in titles)
