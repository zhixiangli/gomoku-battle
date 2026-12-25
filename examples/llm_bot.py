#!/usr/bin/env python3
"""Bring-your-own-key (BYOK) OpenAI-compatible LLM agent template for Gomoku Battle.

Uses only the Python 3 standard library (urllib.request). Configure via env vars or flags:
  OPENAI_API_KEY       API key (required for the default api.openai.com endpoint)
  OPENAI_BASE_URL      Base URL (default: https://api.openai.com/v1)
  OPENAI_MODEL         Model name (default: gpt-4o-mini)
  LLM_BOT_TIMEOUT      HTTP request timeout in seconds (default: 30)
  LLM_BOT_MAX_RETRIES  Retries on malformed or illegal moves (default: 2)
"""

from __future__ import annotations

import argparse
import json
import os
import re
import sys
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable, Mapping, Optional, TextIO

DEFAULT_BASE_URL = "https://api.openai.com/v1"
DEFAULT_MODEL = "gpt-4o-mini"
DEFAULT_TIMEOUT = 30.0
DEFAULT_MAX_RETRIES = 2

_CODE_FENCE_RE = re.compile(r"```(?:json)?\s*(\{.*?\})\s*```", re.DOTALL | re.IGNORECASE)
_JSON_OBJ_RE = re.compile(r"\{[^{}]*\}", re.DOTALL)


def parse_board(chessboard: str) -> dict[tuple[int, int], str]:
    """Decode custom 0-indexed hex moves (B[rc];W[rc]) into a cell-to-stone map."""
    if not chessboard:
        return {}
    return {(int(tok[2], 16), int(tok[3], 16)): tok[0] for tok in chessboard.split(";")}


def format_board_ascii(rows: int, cols: int, board: Mapping[tuple[int, int], str]) -> str:
    """Render the board as a compact ASCII grid labeled with hex axes 0..e."""
    header = "  " + " ".join(f"{c:x}" for c in range(cols))
    lines = [header]
    for r in range(rows):
        cells = " ".join(board.get((r, c), ".") for c in range(cols))
        lines.append(f"{r:x} {cells}")
    return "\n".join(lines)


def _is_exact_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def parse_move_from_text(
    text: str,
    rows: int,
    cols: int,
    occupied: set[tuple[int, int]],
) -> tuple[int, int]:
    """Extract and validate a single legal {"rowIndex": r, "columnIndex": c} object."""
    candidates: list[str] = [text.strip()]
    candidates.extend(match.group(1) for match in _CODE_FENCE_RE.finditer(text))
    candidates.extend(match.group(0) for match in _JSON_OBJ_RE.finditer(text))

    last_error = "Response did not contain a JSON move object"
    for candidate in candidates:
        if not candidate:
            continue
        try:
            obj = json.loads(candidate)
        except json.JSONDecodeError as exc:
            last_error = f"Invalid JSON: {exc}"
            continue
        if not isinstance(obj, dict):
            last_error = "Move JSON must be an object"
            continue
        row = obj.get("rowIndex")
        col = obj.get("columnIndex")
        if not (_is_exact_int(row) and _is_exact_int(col)):
            last_error = "rowIndex and columnIndex must be integers"
            continue
        if not (0 <= row < rows and 0 <= col < cols):
            last_error = f"Move ({row}, {col}) is out of bounds for {rows}x{cols}"
            continue
        if (row, col) in occupied:
            last_error = f"Move ({row}, {col}) is already occupied"
            continue
        return (row, col)

    raise ValueError(last_error)


def build_messages(
    command: str,
    rows: int,
    cols: int,
    chessboard: str,
    retry_reason: Optional[str] = None,
) -> list[dict[str, str]]:
    """Build chat messages describing the current Gomoku position."""
    color = "Black (B)" if command == "NEXT_BLACK" else "White (W)"
    board = parse_board(chessboard)
    user_parts = [
        f"You are playing {color} on a {rows}x{cols} freestyle Gomoku board (5 or more in a row wins).",
        "Rows and columns are 0-indexed (0..14; hex labels 0..e in the grid below).",
        "Current board:\n" + format_board_ascii(rows, cols, board),
        'Reply with ONLY a JSON object using decimal integers, e.g. {"rowIndex":7,"columnIndex":7}.',
    ]
    if retry_reason:
        user_parts.append(f"Your previous reply was rejected: {retry_reason}. Pick a different empty cell.")
    return [
        {
            "role": "system",
            "content": "You are a strong Gomoku player. Output only valid JSON with integer rowIndex and columnIndex.",
        },
        {"role": "user", "content": "\n\n".join(user_parts)},
    ]


def request_completion(
    messages: list[dict[str, str]],
    *,
    base_url: str,
    api_key: Optional[str],
    model: str,
    timeout: float,
    urlopen: Callable[..., Any] = urllib.request.urlopen,
) -> str:
    """Call an OpenAI-compatible /chat/completions endpoint and return message text."""
    parsed = urllib.parse.urlparse(base_url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        raise ValueError("OPENAI_BASE_URL must be an http:// or https:// URL")

    endpoint = base_url.rstrip("/") + "/chat/completions"
    body = json.dumps(
        {
            "model": model,
            "messages": messages,
            "temperature": 0,
        }
    ).encode("utf-8")
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    request = urllib.request.Request(endpoint, data=body, headers=headers, method="POST")
    with urlopen(request, timeout=timeout) as response:
        payload = json.loads(response.read().decode("utf-8"))
    return str(payload["choices"][0]["message"]["content"])


def choose_move(
    command: str,
    rows: int,
    cols: int,
    chessboard: str,
    *,
    base_url: str,
    api_key: Optional[str],
    model: str,
    timeout: float,
    max_retries: int,
    urlopen: Callable[..., Any] = urllib.request.urlopen,
) -> tuple[int, int]:
    """Query the configured model with retries until a legal move is returned."""
    occupied = set(parse_board(chessboard))
    retry_reason: Optional[str] = None
    for _ in range(max_retries + 1):
        messages = build_messages(command, rows, cols, chessboard, retry_reason=retry_reason)
        reply = request_completion(
            messages,
            base_url=base_url,
            api_key=api_key,
            model=model,
            timeout=timeout,
            urlopen=urlopen,
        )
        try:
            return parse_move_from_text(reply, rows, cols, occupied)
        except ValueError as exc:
            retry_reason = str(exc)
    raise RuntimeError(f"Model failed to return a legal move after {max_retries + 1} attempts: {retry_reason}")


def _parse_args(argv: Optional[list[str]], env: Mapping[str, str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="BYOK OpenAI-compatible Gomoku Battle agent")
    parser.add_argument("--base-url", default=env.get("OPENAI_BASE_URL", DEFAULT_BASE_URL))
    parser.add_argument("--model", default=env.get("OPENAI_MODEL", DEFAULT_MODEL))
    parser.add_argument("--timeout", type=float, default=float(env.get("LLM_BOT_TIMEOUT", DEFAULT_TIMEOUT)))
    parser.add_argument(
        "--max-retries",
        type=int,
        default=int(env.get("LLM_BOT_MAX_RETRIES", DEFAULT_MAX_RETRIES)),
    )
    return parser.parse_args(argv)


def main(
    argv: Optional[list[str]] = None,
    *,
    env: Optional[Mapping[str, str]] = None,
    stdin: Optional[TextIO] = None,
    stdout: Optional[TextIO] = None,
    stderr: Optional[TextIO] = None,
) -> int:
    environ = os.environ if env is None else env
    in_stream = sys.stdin if stdin is None else stdin
    out_stream = sys.stdout if stdout is None else stdout
    err_stream = sys.stderr if stderr is None else stderr

    args = _parse_args(argv, environ)
    api_key = environ.get("OPENAI_API_KEY", "").strip() or None
    if api_key is None and args.base_url.rstrip("/") == DEFAULT_BASE_URL:
        print(
            "Error: OPENAI_API_KEY is required for the default OpenAI endpoint "
            "(or pass --base-url for a local OpenAI-compatible server).",
            file=err_stream,
        )
        return 2

    for line in in_stream:
        line = line.strip()
        if not line:
            continue
        try:
            req = json.loads(line)
            rows, cols = int(req["rows"]), int(req["columns"])
            chessboard = req.get("chessboard", "")
            if len(parse_board(chessboard)) >= rows * cols:
                break
            row, col = choose_move(
                req["command"],
                rows,
                cols,
                chessboard,
                base_url=args.base_url,
                api_key=api_key,
                model=args.model,
                timeout=args.timeout,
                max_retries=max(0, args.max_retries),
            )
        except (KeyError, ValueError, RuntimeError, urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            print(f"LLM agent error: {exc}", file=err_stream, flush=True)
            return 1

        out_stream.write(json.dumps({"rowIndex": row, "columnIndex": col}, separators=(",", ":")) + "\n")
        out_stream.flush()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
