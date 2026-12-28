from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock

from pipeline.collect import _collect_rss, parse_deprecation_entries, parse_timestamp
from pipeline.process import final_rank_score
from pipeline.run import _sanitize_cached_alerts
from pipeline.summarize import score_and_enrich


def test_parse_timestamp_clamps_future_dates():
    future = (datetime.now(timezone.utc) + timedelta(days=5)).isoformat().replace("+00:00", "Z")
    parsed = parse_timestamp(future)
    parsed_dt = datetime.fromisoformat(parsed.replace("Z", "+00:00"))
    assert parsed_dt <= datetime.now(timezone.utc) + timedelta(seconds=2)


def test_collect_rss_handles_titleless_bluesky_filters_shorts_and_keywords():
    xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Feed</title>
      <item>
        <link>https://bsky.app/profile/test/post/1</link>
        <description>Release notes for new open-weight inference engine</description>
        <pubDate>Sat, 26 Dec 2026 12:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Make my game please</title>
        <link>https://community.openai.com/t/game/2</link>
        <description>off topic helpdesk noise</description>
        <pubDate>Sat, 26 Dec 2026 12:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Short video</title>
        <link>https://www.youtube.com/shorts/abc123</link>
        <description>inference clip</description>
        <pubDate>Sat, 26 Dec 2026 12:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""
    resp = MagicMock(content=xml, status_code=200)
    resp.raise_for_status = MagicMock()
    session = MagicMock()
    session.get.return_value = resp

    items = _collect_rss(
        session,
        {
            "id": "mix",
            "name": "Mix",
            "url": "https://youtube.com/feeds/videos.xml?channel_id=1",
            "category": "tools",
            "keywords": ["inference"],
            "max_items": 10,
        },
        {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0},
    )
    assert len(items) == 1
    assert items[0].title.startswith("Release notes for new open-weight inference")


def test_deprecation_parser_maps_groq_openai_anthropic_headers():
    groq_html = """<table><tr><th>Deprecated Model</th><th>Shutdown Date</th><th>Recommended Replacement Model ID</th></tr>
      <tr><td>groq/compound</td><td>09/21/26</td><td>—</td></tr></table>"""
    g = parse_deprecation_entries(groq_html)
    assert "groq/compound" in g
    assert g["groq/compound"]["date"] == "09/21/26"

    openai_html = """<table><tr><th>Shutdown date</th><th>Affected model</th><th>Status</th><th>Recommended replacement</th><th>Notice date</th></tr>
      <tr><td>Jan 6, 2027</td><td>tts-1</td><td>Deprecated</td><td>gpt-realtime-2.1-mini</td><td>Oct 1, 2026</td></tr></table>"""
    o = parse_deprecation_entries(openai_html)
    assert "tts-1" in o
    assert o["tts-1"]["date"] == "Jan 6, 2027"
    assert o["tts-1"]["replacement"] == "gpt-realtime-2.1-mini"

    anth_html = """<table><tr><th>API model name</th><th>Current state</th><th>Deprecated</th><th>Tentative retirement date</th></tr>
      <tr><td>claude-fable-5-2</td><td>Active</td><td>N/A</td><td>Not sooner than November 9, 2027</td></tr></table>"""
    a = parse_deprecation_entries(anth_html)
    assert "claude-fable-5-2" in a
    assert a["claude-fable-5-2"]["date"] == "November 9, 2027"
    assert a["claude-fable-5-2"]["status"] == "Active"


def test_alerts_locked_and_cached_pollution_cleaned(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake")

    def fake_post(*args, **kwargs):
        r = MagicMock(status_code=200)
        r.json.return_value = {"choices": [{"message": {"content": '{"ai_score": 8, "category": "alerts"}'}}]}
        return r

    items = [{"id": "1", "title": "Crypto hack uses AI", "category": "tools", "_snippet": "x" * 60}]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    score_and_enrich(items, ai_cfg, {"max_requests": 5, "top_score_limit": 1, "top_enrich_limit": 0}, post_fn=fake_post)
    assert items[0]["category"] == "tools"

    cleaned = _sanitize_cached_alerts([
        {"id": "1", "title": "Crypto hack", "source": "AI News Radar", "category": "alerts", "snippet": "news"},
        {"id": "2", "title": "API outage", "source": "OpenAI Status", "category": "alerts", "snippet": "outage"},
    ])
    assert cleaned[0]["category"] == "tools"
    assert cleaned[1]["category"] == "alerts"


def test_final_rank_score_formula():
    now = datetime(2026, 12, 27, 12, 0, tzinfo=timezone.utc)
    pub = (now - timedelta(hours=12)).isoformat().replace("+00:00", "Z")
    # 8.0 + 5 - floor(12 / 12) = 12.0
    assert final_rank_score({"ai_score": 8.0, "_weight": 5, "published_at": pub}, now=now) == 12.0
    assert final_rank_score({"ai_score": None, "_weight": 5, "published_at": pub}, now=now) == -1.0
