"""Tests for upgraded Alerts: deprecation date parsing, upcoming shutdowns, and new alert sources."""

from datetime import datetime, timedelta, timezone

from pipeline.collect import _collect_deprecation_page, _parse_deprecation_date
from pipeline.run import _OFFICIAL_ALERT_SOURCES


def test_parse_deprecation_date_variants():
    assert _parse_deprecation_date("2027-01-06").date().isoformat() == "2027-01-06"
    assert _parse_deprecation_date("08/16/26").date().isoformat() == "2026-08-16"
    assert _parse_deprecation_date("Jan 6, 2027").date().isoformat() == "2027-01-06"
    assert _parse_deprecation_date("June 9, 2027").date().isoformat() == "2027-06-09"
    assert _parse_deprecation_date("unspecified") is None


def test_deprecation_page_emits_upcoming_shutdowns_even_on_baseline():
    soon = (datetime.now(timezone.utc) + timedelta(days=9)).strftime("%b %d, %Y")
    far = (datetime.now(timezone.utc) + timedelta(days=400)).strftime("%b %d, %Y")
    html = f"""
    <table>
      <tr><th>Shutdown date</th><th>Affected model</th><th>Status</th><th>Recommended replacement</th></tr>
      <tr><td>{soon}</td><td>tts-1</td><td>Deprecated</td><td>gpt-realtime-2.1-mini</td></tr>
      <tr><td>{far}</td><td>future-model</td><td>Active</td><td>—</td></tr>
    </table>
    """

    class FakeResp:
        text = html
        def raise_for_status(self):
            return None

    class FakeSession:
        def get(self, *args, **kwargs):
            return FakeResp()

    src = {
        "id": "openai-deprecations",
        "name": "OpenAI Deprecations",
        "url": "https://platform.openai.com/docs/deprecations",
        "weight": 5,
    }
    items, _ = _collect_deprecation_page(
        FakeSession(), src, {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0}, {}
    )
    assert len(items) == 1
    assert "tts-1" in items[0].title
    assert "retires in" in items[0].title
    assert items[0].category == "alerts"


def test_official_alert_sources_include_live_status_feeds():
    for name in (
        "Claude / Anthropic Status",
        "OpenRouter Status",
        "SpaceXAI / Grok Status",
        "Fireworks AI Status",
        "DeepSeek Status",
        "GitHub Status",
    ):
        assert name in _OFFICIAL_ALERT_SOURCES


def test_distinct_deprecation_alerts_are_not_merged():
    from pipeline.collect import RawItem, is_minor_status_incident
    from pipeline.process import dedupe_and_score

    now_iso = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    raw = [
        RawItem(
            title="tts-1 (retires in 8d · Jan 6, 2027)",
            url="https://platform.openai.com/docs/deprecations?aih_dep=1111111111",
            source="OpenAI Deprecations",
            source_id="openai-deprecations",
            category="alerts",
            weight=5,
            published_at=now_iso,
            snippet="Model: tts-1.",
        ),
        RawItem(
            title="tts-1-hd (retires in 8d · Jan 6, 2027)",
            url="https://platform.openai.com/docs/deprecations?aih_dep=2222222222",
            source="OpenAI Deprecations",
            source_id="openai-deprecations",
            category="alerts",
            weight=5,
            published_at=now_iso,
            snippet="Model: tts-1-hd.",
        ),
    ]
    items = dedupe_and_score(raw, [])
    assert len(items) == 2
    assert is_minor_status_incident("Some users unable to make purchases in the Claude iOS app")
    assert is_minor_status_incident("Scheduled site maintenance")


def test_deprecation_model_normalizes_space_before_comma():
    soon = (datetime.now(timezone.utc) + timedelta(days=12)).strftime("%b %d, %Y")
    html = f"""
    <table>
      <tr><th>Shutdown date</th><th>Affected model</th><th>Status</th><th>Recommended replacement</th></tr>
      <tr><td>{soon}</td><td>gpt-4.1-mini , gpt-4.1-mini-2025-04-14</td><td>Deprecated</td><td>gpt-6-luna , gpt-6-mini</td></tr>
    </table>
    """

    class FakeResp:
        text = html
        def raise_for_status(self):
            return None

    class FakeSession:
        def get(self, *args, **kwargs):
            return FakeResp()

    src = {
        "id": "openai-deprecations",
        "name": "OpenAI Deprecations",
        "url": "https://platform.openai.com/docs/deprecations",
        "weight": 5,
    }
    items, state = _collect_deprecation_page(
        FakeSession(), src, {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0}, {}
    )
    assert len(items) == 1
    assert " , " not in items[0].title
    assert "gpt-4.1-mini, gpt-4.1-mini-2025-04-14" in items[0].title
    entry = next(iter(state.values()))
    assert entry["replacement"] == "gpt-6-luna, gpt-6-mini"


def test_http_get_fails_fast_on_404():
    import pytest
    import requests
    from pipeline.collect import _http_get

    calls = 0

    class Fake404Resp:
        status_code = 404
        def raise_for_status(self):
            raise requests.HTTPError("404 Not Found", response=self)

    class FakeSession:
        def get(self, *args, **kwargs):
            nonlocal calls
            calls += 1
            return Fake404Resp()

    with pytest.raises(RuntimeError, match="HTTP 404"):
        _http_get(
            FakeSession(),
            "https://example.com/missing.xml",
            timeout_sec=5,
            max_retries=3,
            backoff_sec=0.0,
        )
    assert calls == 1
