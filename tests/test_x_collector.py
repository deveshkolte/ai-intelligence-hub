import sys
import types
from datetime import datetime, timezone

import pytest

from pipeline.collect import _collect_x_twscrape, collect_all


def test_x_twscrape_reports_missing_cookie_without_crashing(monkeypatch):
    monkeypatch.delenv("X_COOKIES", raising=False)
    items, health, _ = collect_all(
        [
            {
                "id": "x-ai-voices",
                "name": "X (AI Voices)",
                "type": "x_twscrape",
                "category": "people",
                "cookie_env": "X_COOKIES",
                "handles": ["karpathy"],
                "enabled": True,
            }
        ],
        {"timeout_sec": 5, "max_retries": 0, "backoff_sec": 0},
    )
    assert items == []
    assert len(health) == 1
    assert health[0].ok is False
    assert "X_COOKIES" in (health[0].error or "")


def test_x_twscrape_fetches_original_tweets_and_skips_retweets(monkeypatch):
    monkeypatch.setenv("X_COOKIES", "auth_token=fake; ct0=fake")

    class FakeUser:
        id = 123

    class FakeTweet:
        def __init__(self, tid, text, rt=None):
            self.id = tid
            self.rawContent = text
            self.retweetedTweet = rt
            self.date = datetime(2026, 12, 26, 12, 0, tzinfo=timezone.utc)

    class FakePool:
        async def add_account(self, **kwargs):
            pass

        async def login_all(self):
            pass

    class FakeAPI:
        def __init__(self, db_path):
            self.pool = FakePool()

        async def user_by_login(self, handle):
            return FakeUser()

        async def user_tweets(self, user_id, limit):
            yield FakeTweet(1, "RT ignored", rt=object())
            yield FakeTweet(2, "New eval insight on reasoning models")

    fake_mod = types.ModuleType("twscrape")
    fake_mod.API = FakeAPI
    monkeypatch.setitem(sys.modules, "twscrape", fake_mod)

    items = _collect_x_twscrape(
        {
            "id": "x-ai-voices",
            "name": "X (AI Voices)",
            "category": "people",
            "weight": 5,
            "cookie_env": "X_COOKIES",
            "handles": ["karpathy"],
            "max_per_handle": 3,
        }
    )
    assert len(items) == 1
    assert items[0].url == "https://x.com/karpathy/status/2"
    assert items[0].title.startswith("@karpathy: New eval insight")
    assert items[0].category == "people"
