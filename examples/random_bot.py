#!/usr/bin/env python3
"""Minimal Gomoku Battle agent picking a random legal move over stdio NDJSON."""

import json
import random
import sys


def parse_occupied(chessboard: str) -> set[tuple[int, int]]:
    """Decode custom 0-indexed hex moves (B[rc];W[rc]) into (row, col) pairs."""
    if not chessboard:
        return set()
    return {(int(tok[2], 16), int(tok[3], 16)) for tok in chessboard.split(";")}


def main() -> None:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = json.loads(line)
        rows, cols = int(req["rows"]), int(req["columns"])
        occupied = parse_occupied(req.get("chessboard", ""))
        empty = [(r, c) for r in range(rows) for c in range(cols) if (r, c) not in occupied]
        if not empty:
            break
        row, col = random.choice(empty)
        payload = json.dumps({"rowIndex": row, "columnIndex": col}, separators=(",", ":"))
        print(payload, flush=True)


if __name__ == "__main__":
    main()
