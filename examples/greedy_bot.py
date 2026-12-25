#!/usr/bin/env python3
"""Heuristic Gomoku Battle agent using immediate win/block and line scoring."""

from __future__ import annotations

import json
import sys
from typing import Optional

_DIRECTIONS = ((0, 1), (1, 0), (1, 1), (1, -1))


def parse_board(chessboard: str) -> dict[tuple[int, int], str]:
    """Decode custom 0-indexed hex moves (B[rc];W[rc]) into a cell-to-stone map."""
    if not chessboard:
        return {}
    board: dict[tuple[int, int], str] = {}
    for token in chessboard.split(";"):
        board[(int(token[2], 16), int(token[3], 16))] = token[0]
    return board


def _line_stats(
    board: dict[tuple[int, int], str],
    rows: int,
    cols: int,
    row: int,
    col: int,
    dr: int,
    dc: int,
    stone: str,
) -> tuple[int, int, int]:
    """Return (contiguous_count, open_ends, max_unblocked_span) through (row, col)."""
    count = 1
    open_ends = 0
    span = 1

    for sign in (-1, 1):
        step = 1
        while True:
            nr = row + sign * dr * step
            nc = col + sign * dc * step
            if not (0 <= nr < rows and 0 <= nc < cols):
                break
            if board.get((nr, nc)) == stone:
                count += 1
                span += 1
                step += 1
            else:
                if (nr, nc) not in board:
                    open_ends += 1
                break

        # Continue counting unblocked cells to ignore dead lines shorter than 5.
        while True:
            nr = row + sign * dr * step
            nc = col + sign * dc * step
            if not (0 <= nr < rows and 0 <= nc < cols):
                break
            occupant = board.get((nr, nc))
            if occupant is not None and occupant != stone:
                break
            span += 1
            step += 1

    return count, open_ends, span


def _is_winning_move(
    board: dict[tuple[int, int], str],
    rows: int,
    cols: int,
    row: int,
    col: int,
    stone: str,
) -> bool:
    for dr, dc in _DIRECTIONS:
        count = 1
        for sign in (-1, 1):
            step = 1
            while True:
                nr = row + sign * dr * step
                nc = col + sign * dc * step
                if board.get((nr, nc)) == stone:
                    count += 1
                    step += 1
                else:
                    break
        if count >= 5:
            return True
    return False


def _pattern_score(count: int, open_ends: int, span: int) -> int:
    if span < 5:
        return 0
    if count >= 5:
        return 1_000_000
    if count == 4:
        return 100_000 if open_ends == 2 else 18_000
    if count == 3:
        return 10_000 if open_ends == 2 else 1_200
    if count == 2:
        return 600 if open_ends == 2 else 80
    return 15 if open_ends == 2 else 3


def _candidate_cells(
    board: dict[tuple[int, int], str],
    rows: int,
    cols: int,
) -> list[tuple[int, int]]:
    candidates: set[tuple[int, int]] = set()
    for r, c in board:
        for nr in range(max(0, r - 2), min(rows, r + 3)):
            for nc in range(max(0, c - 2), min(cols, c + 3)):
                if (nr, nc) not in board:
                    candidates.add((nr, nc))
    if candidates:
        return sorted(candidates)
    return [(r, c) for r in range(rows) for c in range(cols) if (r, c) not in board]


def choose_move(
    command: str,
    rows: int,
    cols: int,
    chessboard: str,
) -> Optional[tuple[int, int]]:
    """Choose the highest-scoring legal move for the current turn."""
    me = "B" if command == "NEXT_BLACK" else "W"
    opp = "W" if me == "B" else "B"
    board = parse_board(chessboard)

    if not board:
        return (rows // 2, cols // 2) if rows > 0 and cols > 0 else None
    if len(board) >= rows * cols:
        return None

    candidates = _candidate_cells(board, rows, cols)
    for r, c in candidates:
        if _is_winning_move(board, rows, cols, r, c, me):
            return (r, c)
    for r, c in candidates:
        if _is_winning_move(board, rows, cols, r, c, opp):
            return (r, c)

    center_r, center_c = (rows - 1) / 2.0, (cols - 1) / 2.0
    best_move = candidates[0]
    best_key: tuple[int, float, int, int] = (-1, -1e9, 0, 0)
    for r, c in candidates:
        offense = sum(
            _pattern_score(*_line_stats(board, rows, cols, r, c, dr, dc, me))
            for dr, dc in _DIRECTIONS
        )
        defense = sum(
            _pattern_score(*_line_stats(board, rows, cols, r, c, dr, dc, opp))
            for dr, dc in _DIRECTIONS
        )
        # Slightly favor attacking threats over passive defense.
        score = int(offense * 1.1) + defense
        center_bonus = -((r - center_r) ** 2 + (c - center_c) ** 2)
        key = (score, center_bonus, -r, -c)
        if key > best_key:
            best_key = key
            best_move = (r, c)
    return best_move


def main() -> int:
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = json.loads(line)
        move = choose_move(
            req["command"],
            int(req["rows"]),
            int(req["columns"]),
            req.get("chessboard", ""),
        )
        if move is None:
            break
        payload = json.dumps({"rowIndex": move[0], "columnIndex": move[1]}, separators=(",", ":"))
        print(payload, flush=True)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
