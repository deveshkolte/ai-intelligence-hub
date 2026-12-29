from unittest.mock import MagicMock

from pipeline.run import _prune_stale_forum_noise
from pipeline.summarize import score_and_enrich


def test_when_groq_cap_full_routes_to_openrouter_automatically(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake-groq")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake-or")
    called_urls = []

    def fake_post(url, headers, json, timeout):
        called_urls.append(url)
        assert json.get("response_format") == {"type": "json_object"}
        r = MagicMock(status_code=200)
        r.json.return_value = {"choices": [{"message": {"content": '{"ai_score": 8.0, "category": "models"}'}}]}
        return r

    items = [{"id": "abc123def456", "title": "New release", "category": "models", "_snippet": "x" * 60}]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(
        items,
        ai_cfg,
        {"max_requests": 120, "primary_max_requests": 80, "fallback_max_requests": 40, "top_score_limit": 1, "top_enrich_limit": 0},
        already_used=80,
        already_used_by_provider={"groq": 80, "openrouter": 0},
        post_fn=fake_post,
    )
    assert len(called_urls) == 1
    assert "openrouter.ai" in called_urls[0]
    assert stats["scored"] == 1
    assert stats["by_provider"] == {"groq": 80, "openrouter": 1}
    assert stats["requests_used"] == 81


def test_response_format_400_retries_without_json_mode(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake-groq")
    attempts = []

    def fake_post(url, headers, json, timeout):
        attempts.append("response_format" in json)
        r = MagicMock()
        if len(attempts) == 1:
            r.status_code = 400
            return r
        r.status_code = 200
        r.json.return_value = {"choices": [{"message": {"content": '{"ai_score": 7.0, "category": "tools"}'}}]}
        return r

    items = [{"id": "111222333444", "title": "Tool", "category": "tools", "_snippet": "x" * 60}]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 1,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(
        items, ai_cfg, {"max_requests": 10, "top_score_limit": 1, "top_enrich_limit": 0}, post_fn=fake_post
    )
    assert attempts == [True, False]
    assert stats["scored"] == 1


def test_prune_stale_forum_noise():
    sources = [
        {
            "name": "OpenAI Developer Forum",
            "keywords": ["breaking", "deprecation", "api"],
            "exclude_keywords": ["request for free", "mfa lockout"],
        },
        {"name": "OpenAI News", "enabled": True},
    ]
    items = [
        {"source": "OpenAI Developer Forum", "title": "Request for Free access", "snippet": "api", "published_at": "2026-12-27T01:00:00Z"},
        {"source": "OpenAI Developer Forum", "title": "MFA lockout 2 weeks", "snippet": "api", "published_at": "2026-12-27T01:00:00Z"},
        {"source": "OpenAI Developer Forum", "title": "Who Moderates the Moderators?", "snippet": "random drama", "published_at": "2026-12-27T01:00:00Z"},
        {"source": "OpenAI Developer Forum", "title": "Responses API breaking regression", "snippet": "", "published_at": "2026-12-27T01:00:00Z"},
        {"source": "OpenAI News", "title": "Future post", "snippet": "", "published_at": "2099-01-01T00:00:00Z"},
    ]
    kept = _prune_stale_forum_noise(items, sources)
    assert len(kept) == 2
    assert kept[0]["title"] == "Responses API breaking regression"
    assert kept[1]["source"] == "OpenAI News"
    assert kept[1]["published_at"] < "2099-01-01T00:00:00Z"
