"""Tests for YouTube AI-channel description extraction and promo filtering."""

from pipeline.collect import extract_youtube_knowledge


def test_extract_youtube_knowledge_keeps_chapters_and_primary_links_drops_promo():
    raw = """
    Deep breakdown of GPT-6.3 Astra and Model 7 evaluations.
    Exclusive Patreon Vids ($9!): https://www.patreon.com/AIExplained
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
    assert "00:00 - Introduction" in snippet
    assert "Patreon" not in snippet
    assert "Brand inquiries" not in snippet
    assert "https://www.anthropic.com/research/paper.pdf" in links
    assert "https://openai.com/index/gpt-6-3-astra/" in links
    assert all("patreon.com" not in u and "x.com" not in u for u in links)


def test_youtube_clickbait_scores_capped_at_7():
    from pipeline.summarize import _apply_validated_score

    it = {
        "title": "GPT-6.3 Beats Everything? Grok 4.8 TOMORROW!",
        "source": "YouTube — Universe of AI",
        "category": "models",
    }
    _apply_validated_score(it, (9.0, "models"), "snippet")
    assert it["ai_score"] == 7.0
