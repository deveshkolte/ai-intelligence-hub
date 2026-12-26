import pytest

from pipeline.url_utils import (
    canonicalize_url,
    is_safe_http_url,
    item_id_from_url,
    strip_html,
)


def test_is_safe_http_url():
    assert is_safe_http_url("https://example.com/a")
    assert is_safe_http_url("http://example.com")
    assert not is_safe_http_url("javascript:alert(1)")
    assert not is_safe_http_url("data:text/html,hi")
    assert not is_safe_http_url("ftp://example.com/file")
    assert not is_safe_http_url("/relative/path")
    assert not is_safe_http_url("")


def test_canonicalize_strips_tracking_fragment_and_trailing_slash():
    a = "HTTPS://Example.COM:443/blog//post/?utm_source=x&b=2&a=1&fbclid=abc#section"
    b = "https://example.com/blog/post?a=1&b=2"
    assert canonicalize_url(a) == b
    assert item_id_from_url(a) == item_id_from_url(b)


def test_canonicalize_rejects_unsafe_url():
    with pytest.raises(ValueError):
        canonicalize_url("javascript:void(0)")


def test_strip_html():
    assert strip_html("<p>Hello <b>world</b></p>\n\t!") == "Hello world !"
    assert strip_html(None) == ""
