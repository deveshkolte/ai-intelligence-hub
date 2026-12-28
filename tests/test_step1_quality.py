from pipeline.collect import is_mostly_english
from pipeline.process import normalize_release_title
from pipeline.run import _prune_stale_forum_noise


def test_is_mostly_english_rejects_cjk_posts():
    assert is_mostly_english("OpenAI releases new reasoning model v2")
    assert not is_mostly_english("免费：做 SEO 有关键词挖掘，做 GEO 的 Prompt Research 呢？")
    assert not is_mostly_english("Museで作った、かわいくて便利なダッシュボードを紹介する動画")


def test_normalize_release_title_handles_build_tags():
    assert normalize_release_title("b13734", "llama.cpp Releases") == "llama.cpp Releases b13734"
    assert normalize_release_title("v0.36.0", "vLLM Releases") == "vLLM Releases v0.36.0"
    assert normalize_release_title("Big Release Notes", "vLLM Releases") == "Big Release Notes"


def test_prune_drops_cached_cjk_and_prefixes_build_tag():
    items = [
        {"source": "AI News Radar", "title": "免费：做 SEO 有关键词挖掘", "snippet": "", "published_at": "2026-12-28T01:00:00Z"},
        {"source": "llama.cpp Releases", "title": "b13734", "snippet": "", "published_at": "2026-12-28T01:00:00Z"},
    ]
    kept = _prune_stale_forum_noise(items, [])
    assert len(kept) == 1
    assert kept[0]["title"] == "llama.cpp Releases b13734"
