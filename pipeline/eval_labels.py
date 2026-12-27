"""Evaluate top-10 Brief quality against Devesh's hand-labeled 30-item file.

Expected JSON format (labels.json):
[
  {"id": "<sha256>", "label": "must_see" | "fine" | "noise"}
]
"""

from __future__ import annotations

import argparse
import json
from pathlib import Path


def main() -> int:
    parser = argparse.ArgumentParser(description="Score top-10 Brief noise against hand labels")
    parser.add_argument("--feed", type=Path, default=Path("data/feed.json"))
    parser.add_argument("--labels", type=Path, required=True)
    args = parser.parse_args()

    feed = json.loads(args.feed.read_text(encoding="utf-8"))
    labels = {row["id"]: row["label"] for row in json.loads(args.labels.read_text(encoding="utf-8"))}

    top10 = feed.get("items", [])[:10]
    counts = {"must_see": 0, "fine": 0, "noise": 0, "unlabeled": 0}
    for it in top10:
        lbl = labels.get(it["id"], "unlabeled")
        counts[lbl if lbl in counts else "unlabeled"] += 1

    print(f"Top 10 breakdown: {counts}")
    print(f"Noise in top 10: {counts['noise']}/10")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
