from pipeline.collect import parse_deprecation_entries
from pipeline.run import _is_legacy_hash_alert, _load_daily_budget
from pipeline.summarize import score_and_enrich


def test_parse_deprecation_entries_html_and_markdown():
    html = """
    <table>
      <tr><th>Model ID</th><th>Shutdown Date</th><th>Replacement</th></tr>
      <tr><td>llama-3.1-8b-instant</td><td>2026-08-16</td><td>openai/gpt-oss-20b</td></tr>
    </table>
    """
    parsed = parse_deprecation_entries(html)
    assert "llama-3.1-8b-instant" in parsed
    assert parsed["llama-3.1-8b-instant"]["date"] == "2026-08-16"
    assert parsed["llama-3.1-8b-instant"]["replacement"] == "openai/gpt-oss-20b"

    md = """
    | Model | Deprecation Date | Replacement |
    | --- | --- | --- |
    | gemini-2.0-pro | Oct 1, 2026 | gemini-2.5-pro |
    """
    md_parsed = parse_deprecation_entries(md)
    assert "gemini-2.0-pro" in md_parsed
    assert md_parsed["gemini-2.0-pro"]["date"] == "Oct 1, 2026"


def test_legacy_hash_alert_detection():
    assert _is_legacy_hash_alert(
        {"title": "Gemini Deprecations changed — check for model shutdowns or pricing updates", "snippet": ""}
    )
    assert _is_legacy_hash_alert(
        {"title": "Alert", "snippet": "Page content hash changed (aaaa -> bbbb)."}
    )
    assert not _is_legacy_hash_alert(
        {"title": "Gemini Deprecations: gemini-2.0 (new, 2026-10-01)", "snippet": "Model: gemini-2.0"}
    )


def test_daily_budget_persists_across_runs_same_day():
    state = {"llm_budget": {"date": "2026-12-27", "used": 78}}
    assert _load_daily_budget(state, "2026-12-27") == (78, {"groq": 78})
    assert _load_daily_budget(state, "2026-12-28") == (0, {})


def test_score_and_enrich_respects_already_used_budget(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake")
    calls = 0

    def fake_post(*args, **kwargs):
        nonlocal calls
        calls += 1
        class R:
            status_code = 200
            def json(self):
                return {"choices": [{"message": {"content": '{"ai_score": 7, "category": "models"}'}}]}
        return R()

    items = [{"id": str(i), "title": f"AI {i}", "category": "models", "_snippet": "x" * 50} for i in range(5)]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(
        items, ai_cfg, {"max_requests": 80, "top_score_limit": 5, "top_enrich_limit": 0},
        already_used=78, post_fn=fake_post,
    )
    assert calls == 2
    assert stats["requests_used"] == 80
