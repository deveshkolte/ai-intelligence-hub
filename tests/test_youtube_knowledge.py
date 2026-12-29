"""Tests for YouTube AI-channel description extraction, promo filtering, retro-cap, and enrich cap."""

from pipeline.collect import RawItem, extract_youtube_knowledge, is_yt_promo_url
from pipeline.process import dedupe_and_score
from pipeline.run import _prune_stale_forum_noise
from pipeline.summarize import _apply_validated_score, score_and_enrich


def test_extract_youtube_knowledge_keeps_newlines_chapters_and_drops_promo():
    raw = """
    Deep breakdown of GPT-6.3 Astra and Model 7 evaluations.
    Exclusive Patreon Vids ($9!): https://www.patreon.com/AIExplained
    Try leading open models with $5 in free credits on Crusoe: https://console.crusoecloud.com/foo
    Download Cloudroom for free: https://cloudroom.dev/try/director-yt
    📘 Free playbook: https://stayingahead.com/ai-money-stories
    Broken link: https://links.stayingahead.com/YT[CODE
    FutureTools newsletter: https://futuretools.io/newsletter
    Launch your own 24/7 private Hermes Agent on Hostinger: https://hostinger.com/hermes
    Join The AI Advantage Club
    Follow me on Twitter: https://x.com/someone
    Chapters:
    00:00 - Introduction
    05:00 - Benchmarks
    Anthropic paper: https://www.anthropic.com/research/paper.pdf
    OpenAI announcement: https://openai.com/index/gpt-6-3-astra/
    ______________________________________________
    Brand inquiries: test@example.com
    """
    snippet, links = extract_youtube_knowledge(raw)
    assert "GPT-6.3 Astra" in snippet
    assert "\n00:00 - Introduction\n05:00 - Benchmarks" in snippet
    for bad in ("Patreon", "Crusoe", "Cloudroom", "Free playbook", "Hostinger", "AI Advantage Club", "Brand inquiries"):
        assert bad not in snippet
    assert links == [
        "https://www.anthropic.com/research/paper.pdf",
        "https://openai.com/index/gpt-6-3-astra/",
    ]
    assert is_yt_promo_url("https://links.stayingahead.com/YT[CODE")
    assert is_yt_promo_url("https://futuretools.io/newsletter")


def test_process_preserves_600_char_youtube_snippet():
    long_desc = "Intro line\n" + ("01:00 Chapter topic detail\n" * 20)
    raw = [
        RawItem(
            title="Long YT Video",
            url="https://www.youtube.com/watch?v=abcdefghijk",
            source="YouTube — AI Explained",
            source_id="yt-ai-explained",
            category="research",
            weight=4,
            published_at="2026-12-29T00:00:00Z",
            snippet=long_desc[:600],
        )
    ]
    items = dedupe_and_score(raw, [])
    assert len(items[0]["snippet"]) > 400


def test_youtube_clickbait_scores_capped_at_7():
    it = {
        "title": "GPT-6.3 Beats Everything? Grok 4.8 TOMORROW!",
        "source": "YouTube — Universe of AI",
        "category": "models",
    }
    _apply_validated_score(it, (9.0, "models"), "snippet")
    assert it["ai_score"] == 7.0


def test_prune_retro_caps_cached_youtube_and_cleans_promo_links():
    cached = [
        {
            "source": "YouTube — Universe of AI",
            "title": "Clickbait Roundup",
            "ai_score": 9.0,
            "snippet": "Try leading open models with $5 in free credits | Real topic summary",
            "other_links": [
                "https://stayingahead.com/foo",
                "https://links.stayingahead.com/YT[CODE",
                "https://openai.com/index/real/",
            ],
            "published_at": "2026-12-29T00:00:00Z",
        }
    ]
    kept = _prune_stale_forum_noise(cached, [])
    assert kept[0]["ai_score"] == 7.0
    assert kept[0]["other_links"] == ["https://openai.com/index/real/"]
    assert "free credits" not in kept[0]["snippet"]
    assert "Real topic summary" in kept[0]["snippet"]


def test_dedicated_youtube_enrich_limit(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake")
    calls = {"n": 0}

    def fake_post(*args, **kwargs):
        calls["n"] += 1
        body = kwargs.get("json", {})
        sys_msg = body["messages"][0]["content"]

        class R:
            status_code = 200

            def json(self):
                if "summarizer" in sys_msg:
                    return {
                        "choices": [
                            {
                                "message": {
                                    "content": '{"summary": "S", "why_it_matters": "W", "term": "KV cache: stores attention keys and values."}'
                                }
                            }
                        ]
                    }
                return {"choices": [{"message": {"content": '{"ai_score": 6.5, "category": "models"}'}}]}

        return R()

    items = [
        {"id": "1", "title": "Lab post", "source": "OpenAI News", "category": "models", "_snippet": "Long enough snippet for testing."},
        {"id": "2", "title": "YT video", "source": "YouTube — AI Explained", "category": "research", "published_at": "2026-12-29T02:00:00Z", "_snippet": "Long enough video snippet for testing."},
    ]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    stats = score_and_enrich(
        items,
        ai_cfg,
        {"max_requests": 20, "top_score_limit": 2, "score_batch_size": 1, "top_enrich_limit": 1, "youtube_enrich_limit": 1},
        post_fn=fake_post,
    )
    assert stats["enriched"] == 2
    assert items[1]["summary"] is not None
