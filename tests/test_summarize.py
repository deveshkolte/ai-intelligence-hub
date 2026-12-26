from unittest.mock import MagicMock

from pipeline.summarize import (
    RequestBudget,
    _SYSTEM_SCORE,
    _validate_score_payload,
    score_and_enrich,
)


def _mock_resp(status: int, content: str = ""):
    resp = MagicMock()
    resp.status_code = status
    resp.json.return_value = {"choices": [{"message": {"content": content}}]}
    return resp


def test_request_budget_hard_cap():
    budget = RequestBudget(max_requests=2)
    assert budget.spend() is True
    assert budget.spend() is True
    assert budget.spend() is False
    assert budget.used == 2


def test_validate_score_rejects_bad_types():
    assert _validate_score_payload({"ai_score": True, "category": "models"}, "tools") is None
    assert _validate_score_payload({"ai_score": 15, "category": "unknown"}, "tools") == (10.0, "tools")


def test_score_and_enrich_falls_back_to_openrouter(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "test-groq")
    monkeypatch.setenv("OPENROUTER_API_KEY", "test-or")
    calls = []

    def fake_post(url, headers, json, timeout):
        calls.append(url)
        if "groq" in url:
            return _mock_resp(500)
        if "ai news triage" in json["messages"][0]["content"].lower():
            return _mock_resp(200, '{"ai_score": 8.5, "category": "agents"}')
        return _mock_resp(200, '{"summary": "Short summary.", "why_it_matters": "Matters.", "term": "MCP: Model Context Protocol"}')

    items = [{"id": "1", "title": "Agent Update", "category": "tools", "score": 5, "_snippet": "A" * 60}]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m1", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(items, ai_cfg, {"max_requests": 10, "top_score_limit": 5, "top_enrich_limit": 1}, post_fn=fake_post)
    assert stats["scored"] == 1
    assert stats["enriched"] == 1
    assert stats["requests_used"] == 4  # 2 primary failures + 2 fallback successes
    assert items[0]["ai_score"] == 8.5
    assert items[0]["category"] == "agents"
    assert items[0]["summary"].startswith("[AI summary]")


def test_score_prompt_downscores_off_topic_posts():
    lowered = _SYSTEM_SCORE.lower()
    assert "off-topic" in lowered
    assert "0-2" in lowered
    assert "untrusted data" in lowered
