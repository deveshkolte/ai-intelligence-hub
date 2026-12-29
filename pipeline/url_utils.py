"""URL validation, canonicalization, and stable item ID hashing."""

from __future__ import annotations

import hashlib
import html
import re
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

ALLOWED_SCHEMES = frozenset({"http", "https"})

_TRACKING_PARAMS = frozenset(
    {
        "fbclid",
        "gclid",
        "dclid",
        "mc_cid",
        "mc_eid",
        "ref",
        "ref_src",
        "source",
        "spm",
        "igshid",
    }
)
_TRACKING_PREFIXES = ("utm_", "mtm_", "pk_")
_HTML_TAG_RE = re.compile(r"<[^>]+>")
_WS_RE = re.compile(r"\s+")


def is_safe_http_url(url: str) -> bool:
    """Return True only for absolute http/https URLs with a non-empty host."""
    if not isinstance(url, str):
        return False
    raw = url.strip()
    if not raw or any(ord(ch) < 32 for ch in raw):
        return False
    try:
        parts = urlsplit(raw)
    except ValueError:
        return False
    return parts.scheme.lower() in ALLOWED_SCHEMES and bool(parts.netloc)


def canonicalize_url(url: str) -> str:
    """Normalize an http/https URL for deduplication and hashing.

    Strips fragments, common tracking query params, default ports, lowercases
    scheme and host, sorts remaining query params, and trims trailing slashes
    on non-root paths. Raises ValueError for non-http(s) URLs.
    """
    if not is_safe_http_url(url):
        raise ValueError(f"Unsupported or invalid URL: {url!r}")

    parts = urlsplit(url.strip())
    scheme = parts.scheme.lower()
    host = (parts.hostname or "").lower()
    port = parts.port
    if (scheme == "http" and port == 80) or (scheme == "https" and port == 443):
        port = None
    netloc = f"{host}:{port}" if port else host

    path = re.sub(r"/{2,}", "/", parts.path or "/")
    if path != "/" and path.endswith("/"):
        path = path.rstrip("/")

    filtered_query = []
    for k, v in parse_qsl(parts.query, keep_blank_values=False):
        kl = k.lower()
        if kl in _TRACKING_PARAMS or kl.startswith(_TRACKING_PREFIXES):
            continue
        filtered_query.append((k, v))
    filtered_query.sort()
    query = urlencode(filtered_query, doseq=True)

    return urlunsplit((scheme, netloc, path, query, ""))


def item_id_from_url(url: str) -> str:
    """Return sha256 hex digest of the canonical URL."""
    canonical = canonicalize_url(url)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def strip_html(text: str | None) -> str:
    """Remove HTML tags, decode entities (even double-encoded), and collapse whitespace."""
    if not text:
        return ""
    unescaped = html.unescape(str(text))
    cleaned = _HTML_TAG_RE.sub(" ", unescaped)
    cleaned = html.unescape(cleaned).replace("\xa0", " ")
    return _WS_RE.sub(" ", cleaned).strip()
