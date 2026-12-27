import sys
import types

from pipeline.enrich_fetch import fetch_article_excerpt


def test_fetch_article_excerpt_rejects_unsafe_url():
    assert fetch_article_excerpt("javascript:alert(1)") is None
    assert fetch_article_excerpt("file:///etc/passwd") is None


def test_fetch_article_excerpt_graceful_when_crawl4ai_missing(monkeypatch):
    monkeypatch.setitem(sys.modules, "crawl4ai", None)
    assert fetch_article_excerpt("https://example.com/post") is None


def test_fetch_article_excerpt_caps_output_and_strips_html(monkeypatch):
    class FakeResult:
        markdown = "<p>" + ("word " * 300) + "</p>"

    class FakeCrawler:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def arun(self, url):
            assert url == "https://example.com/post"
            return FakeResult()

    fake_mod = types.ModuleType("crawl4ai")
    fake_mod.AsyncWebCrawler = FakeCrawler
    monkeypatch.setitem(sys.modules, "crawl4ai", fake_mod)

    out = fetch_article_excerpt("https://example.com/post")
    assert out is not None
    assert "<p>" not in out
    assert len(out) <= 600
