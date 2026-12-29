"""Tests for Phase A curation: pyramid weights, prerelease/status filters, term sanitization, patch caps."""

from pathlib import Path

import yaml

from pipeline.collect import is_minor_status_incident, is_prerelease_tag
from pipeline.export import sanitize_item
from pipeline.process import select_diverse_candidates
from pipeline.summarize import PROMPT_VERSION, _apply_validated_score, sanitize_term


def test_source_weights_form_pyramid():
    cfg = yaml.safe_load(Path("pipeline/sources.yaml").read_text(encoding="utf-8"))
    enabled = [s for s in cfg["sources"] if s.get("enabled", True) and s.get("type") != "x_scweet"]
    w5 = [s["name"] for s in enabled if int(s.get("weight", 0)) == 5]
    w2 = [s["name"] for s in enabled if int(s.get("weight", 0)) == 2]
    assert len(w5) <= 12, f"Too many weight-5 sources: {w5}"
    assert len(w2) >= 5, f"Expected noisy sources demoted to weight-2, got: {w2}"


def test_prerelease_tag_filter():
    assert is_prerelease_tag("Release v0.32.0-nightly.20261226.5f94f7f4")
    assert is_prerelease_tag("v2.1.0-rc1")
    assert is_prerelease_tag("v3.0.0-alpha.2")
    assert is_prerelease_tag("v1.4.0-beta")
    assert not is_prerelease_tag("v0.12.0")
    assert not is_prerelease_tag("llama.cpp Releases b13734")
    assert not is_prerelease_tag("Release 2.0: major agent update")


def test_minor_status_incident_filter():
    assert is_minor_status_incident("Issue creating new support requests")
    assert is_minor_status_incident("Help center slow", "Elevated latency on help center")
    assert not is_minor_status_incident("Elevated errors and latency across several APIs")
    assert not is_minor_status_incident("Issues with Codex reviews and API webhooks")


def test_select_diverse_candidates_caps_releases_at_one():
    items = [
        {"id": f"r{i}", "source": "llama.cpp Releases", "score": 20 - i}
        for i in range(6)
    ] + [
        {"id": f"n{i}", "source": "OpenAI News", "score": 10 - i}
        for i in range(4)
    ] + [
        {"id": f"a{i}", "source": "Anthropic News", "score": 9 - i}
        for i in range(3)
    ]
    chosen = select_diverse_candidates(items, limit=5, per_source_cap=2, release_source_cap=1)
    llama = [it for it in chosen if it["source"] == "llama.cpp Releases"]
    openai = [it for it in chosen if it["source"] == "OpenAI News"]
    anthropic = [it for it in chosen if it["source"] == "Anthropic News"]
    assert len(llama) == 1
    assert len(openai) == 2
    assert len(anthropic) == 2


def test_sanitize_term_enforces_format_and_rejects_noise():
    assert sanitize_term("BF16: 16-bit floating-point format balancing range and speed.") is not None
    assert sanitize_term("KV cache – stores attention keys/values to speed decoding.") == (
        "KV cache: stores attention keys/values to speed decoding."
    )
    assert sanitize_term("Hidden trigger that activates malicious behavior in a model.") is None
    assert sanitize_term("keyword mining: extracting high-value search terms for SEO") is None
    assert sanitize_term("anti-detect fingerprinting: techniques to avoid browser tracking.") is None
    assert sanitize_term("Term: system prompt: a pre-defined instruction guiding AI behavior.") == (
        "System prompt: a pre-defined instruction guiding AI behavior."
    )
    assert sanitize_term("tts-1-hd: OpenAI text-to-speech model slated for retirement.") == (
        "tts-1-hd: OpenAI text-to-speech model slated for retirement."
    )
    assert sanitize_term("a: short") is None
    assert sanitize_term(None) is None


def test_patch_and_build_releases_capped_at_5():
    assert PROMPT_VERSION == "v4"
    it = {"title": "llama.cpp Releases b13734", "source": "llama.cpp Releases", "category": "open-source"}
    _apply_validated_score(it, (8.5, "open-source"), "snippet")
    assert it["ai_score"] == 5.0

    it2 = {"title": "LangGraph Releases langgraph==1.3.5", "source": "LangGraph Releases", "category": "agents"}
    _apply_validated_score(it2, (9.0, "agents"), "snippet")
    assert it2["ai_score"] == 5.0

    it3 = {"title": "OpenAI launches GPT-5.2 API", "source": "OpenAI News", "category": "models"}
    _apply_validated_score(it3, (9.5, "models"), "snippet")
    assert it3["ai_score"] == 9.5


def test_export_includes_clamped_source_weight_and_sanitizes_term():
    raw = {
        "id": "abc",
        "title": "Test",
        "url": "https://example.com/post",
        "source": "OpenAI News",
        "category": "models",
        "published_at": "2026-12-28T00:00:00Z",
        "score": 10,
        "ai_score": 8.0,
        "summary": "S",
        "why_it_matters": "W",
        "term": "keyword mining: extracting high-value search terms for SEO",
        "_weight": 9,
    }
    out = sanitize_item(raw)
    assert out is not None
    assert out["source_weight"] == 5
    assert out["term"] is None
