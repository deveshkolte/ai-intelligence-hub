import sys
import types

from pipeline.collect import _collect_x_scweet, _extract_auth_token, collect_all


def test_x_scweet_reports_missing_token_without_crashing(monkeypatch):
    monkeypatch.delenv("X_AUTH_TOKEN", raising=False)
    monkeypatch.delenv("X_COOKIES", raising=False)
    items, health, _ = collect_all(
        [
            {
                "id": "x-ai-voices",
                "name": "X (AI Voices)",
                "type": "x_scweet",
                "category": "people",
                "handles": ["karpathy"],
                "enabled": True,
            }
        ],
        {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0},
    )
    assert items == []
    assert health[0].ok is False
    assert "Scweet" in (health[0].error or "")


def test_extract_auth_token_from_direct_or_cookie(monkeypatch):
    monkeypatch.delenv("X_AUTH_TOKEN", raising=False)
    monkeypatch.setenv("X_COOKIES", "auth_token=abc123; ct0=xyz789")
    assert _extract_auth_token({}) == "abc123"
    monkeypatch.setenv("X_AUTH_TOKEN", "direct999")
    assert _extract_auth_token({}) == "direct999"


def test_x_scweet_maps_and_dedupes_tweet_records(monkeypatch):
    monkeypatch.setenv("X_AUTH_TOKEN", "fake-token")

    class FakeScweet:
        def __init__(self, auth_token):
            assert auth_token == "fake-token"

        def get_profile_tweets(self, handles, limit=None, max_empty_pages=1):
            return [
                {
                    "tweet_id": "2090",
                    "text": "<b>New benchmark</b> released for coding agents",
                    "timestamp": "Wed Aug 19 23:59:45 +0000 2026",
                    "tweet_url": "https://x.com/karpathy/status/2090",
                    "user": {"screen_name": "karpathy"},
                },
                {
                    "tweet_id": "2090",
                    "text": "Duplicate tweet id",
                    "timestamp": "Wed Aug 19 23:59:45 +0000 2026",
                    "tweet_url": "https://x.com/karpathy/status/2090",
                    "user": {"screen_name": "karpathy"},
                },
            ]

    fake_mod = types.ModuleType("Scweet")
    fake_mod.Scweet = FakeScweet
    monkeypatch.setitem(sys.modules, "Scweet", fake_mod)

    items = _collect_x_scweet(
        {
            "id": "x-ai-voices",
            "name": "X (AI Voices)",
            "category": "people",
            "weight": 5,
            "handles": ["karpathy"],
            "max_items": 10,
        }
    )
    assert len(items) == 1
    assert items[0].url == "https://x.com/karpathy/status/2090"
    assert items[0].title.startswith("@karpathy: New benchmark")
    assert "<b>" not in items[0].snippet
