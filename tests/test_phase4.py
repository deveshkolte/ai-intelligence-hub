from datetime import datetime, timezone

from pipeline.collect import RawItem
from pipeline.process import dedupe_and_score, extract_arxiv_id, normalize_release_title
from pipeline.summarize import score_and_enrich


def test_dedupe_merges_arxiv_and_hf_papers_by_arxiv_id():
    ts = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    raw = [
        RawItem("Reasoning Paper X", "https://arxiv.org/abs/2612.12345v2", "arXiv", "ax", "research", 4, ts, "abstract"),
        RawItem("Reasoning Paper X", "https://huggingface.co/papers/2612.12345", "HF Daily Papers", "hf", "research", 4, ts, "summary"),
    ]
    assert extract_arxiv_id(raw[0].url) == "2612.12345"
    assert extract_arxiv_id(raw[1].url) == "2612.12345"
    items = dedupe_and_score(raw, ["reasoning"], now=datetime.now(timezone.utc))
    assert len(items) == 1
    assert len(items[0]["other_links"]) >= 1


def test_dedupe_merges_similar_titles_and_prefixes_version_only_release():
    ts = datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
    assert normalize_release_title("v2.24.0", "Anthropic SDK Releases") == "Anthropic SDK Releases v2.24.0"
    raw = [
        RawItem("OpenAI releases new reasoning benchmark suite", "https://a.com/1", "A", "a", "models", 4, ts, ""),
        RawItem("OpenAI releases new reasoning benchmark suite!", "https://b.com/2", "B", "b", "models", 4, ts, ""),
    ]
    items = dedupe_and_score(raw, ["openai"], now=datetime.now(timezone.utc))
    assert len(items) == 1


def test_headline_only_items_hard_capped_at_6(monkeypatch):
    monkeypatch.setenv("GROQ_API_KEY", "fake")
    monkeypatch.setenv("OPENROUTER_API_KEY", "fake")

    def fake_post(*args, **kwargs):
        class R:
            status_code = 200
            def json(self):
                return {"choices": [{"message": {"content": '{"ai_score": 9.5, "category": "models"}'}}]}
        return R()

    items = [{"id": "1", "title": "Big rumor", "category": "models", "_snippet": ""}]
    ai_cfg = {
        "primary": {"provider": "groq", "base_url": "https://api.groq.com/openai/v1", "model": "m", "api_key_env": "GROQ_API_KEY"},
        "fallback": {"provider": "openrouter", "base_url": "https://openrouter.ai/api/v1", "model": "m2", "api_key_env": "OPENROUTER_API_KEY"},
        "max_retries": 0,
        "throttle_sec": 0,
    }
    score_and_enrich(items, ai_cfg, {"max_requests": 10, "top_score_limit": 1, "top_enrich_limit": 0}, post_fn=fake_post)
    assert items[0]["ai_score"] == 6.0
