from unittest.mock import MagicMock

from pipeline.collect import _collect_rss
from pipeline.summarize import score_and_enrich


def test_batch_scoring_scores_multiple_items_in_one_request(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake")
    calls = 0

    def fake_post(url, headers, json, timeout):
        nonlocal calls
        calls += 1
        r = MagicMock(status_code=200)
        r.json.return_value = {
            "choices": [
                {
                    "message": {
                        "content": '{"results": ['
                        '{"id": "aaaaaaaaaaaa", "ai_score": 8.5, "category": "models"},'
                        '{"id": "bbbbbbbbbbbb", "ai_score": 9.0, "category": "alerts"},'
                        '{"id": "cccccccccccc", "ai_score": 9.5, "category": "tools"}'
                        ']}'
                    }
                }
            ]
        }
        return r

    items = [
        {"id": "aaaaaaaaaaaa11", "title": "Model X", "category": "models", "_snippet": "x" * 60},
        {"id": "bbbbbbbbbbbb22", "title": "Crypto news", "category": "tools", "_snippet": "x" * 60},
        {"id": "cccccccccccc33", "title": "Headline rumor", "category": "tools", "_snippet": ""},
    ]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(
        items, ai_cfg, {"max_requests": 20, "top_score_limit": 10, "score_batch_size": 10, "top_enrich_limit": 0}, post_fn=fake_post
    )
    assert calls == 1
    assert stats["requests_used"] == 1
    assert stats["scored"] == 3
    assert items[0]["ai_score"] == 8.5
    assert items[1]["category"] == "tools"  # locked off 'alerts'
    assert items[2]["ai_score"] == 6.0  # headline-only hard cap


def test_batch_scoring_falls_back_to_single_on_invalid_batch_json(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake")
    calls = 0

    def fake_post(url, headers, json, timeout):
        nonlocal calls
        calls += 1
        r = MagicMock(status_code=200)
        if calls == 1:
            r.json.return_value = {"choices": [{"message": {"content": "not json"}}]}
        else:
            r.json.return_value = {"choices": [{"message": {"content": '{"ai_score": 7.0, "category": "models"}'}}]}
        return r

    items = [
        {"id": "111111111111", "title": "A", "category": "models", "_snippet": "x" * 60},
        {"id": "222222222222", "title": "B", "category": "models", "_snippet": "x" * 60},
    ]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(
        items, ai_cfg, {"max_requests": 10, "top_score_limit": 2, "score_batch_size": 2, "top_enrich_limit": 0}, post_fn=fake_post
    )
    assert stats["scored"] == 2
    assert calls == 3


def test_collect_rss_exclude_keywords_drops_helpdesk_noise():
    xml = b"""<?xml version="1.0" encoding="UTF-8"?>
    <rss version="2.0"><channel><title>Forum</title>
      <item>
        <title>Subject: Request for Free GPT-6.3 Astra Access</title>
        <link>https://community.openai.com/t/free/1</link>
        <description>Please give free access to Responses API</description>
        <pubDate>Sun, 27 Dec 2026 08:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Codex Desktop Phone Verification Fails in Indonesia</title>
        <link>https://community.openai.com/t/phone/2</link>
        <description>Rate limit and phone verification issue</description>
        <pubDate>Sun, 27 Dec 2026 08:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Responses API breaking change on tool_choice</title>
        <link>https://community.openai.com/t/api/3</link>
        <description>Breaking regression after release</description>
        <pubDate>Sun, 27 Dec 2026 08:00:00 GMT</pubDate>
      </item>
    </channel></rss>"""
    resp = MagicMock(content=xml, status_code=200)
    resp.raise_for_status = MagicMock()
    session = MagicMock()
    session.get.return_value = resp

    items = _collect_rss(
        session,
        {
            "id": "openai-forum",
            "name": "OpenAI Forum",
            "url": "https://community.openai.com/latest.rss",
            "category": "tools",
            "keywords": ["responses api", "breaking", "rate limit"],
            "exclude_keywords": ["request for free", "phone verification"],
            "max_items": 10,
        },
        {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0},
    )
    assert len(items) == 1
    assert "Responses API breaking change" in items[0].title
