#!/usr/bin/env python3
"""Verify that a Gomoku Battle agent follows the stdio NDJSON protocol."""

from __future__ import annotations

import argparse
import json
import os
import queue
import subprocess
import sys
import threading
import time
from typing import Any, Optional

BOARD_SIZE = 15


def _is_exact_int(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool)


def _encode_move(player: str, row: int, col: int) -> str:
    return f"{player}[{row:x}{col:x}]"


def _build_nearly_full_board() -> tuple[str, tuple[int, int]]:
    """Build a valid 224-stone non-winning 15x15 board leaving only (14, 12) empty."""
    empty_cell = (14, 12)
    blacks: list[tuple[int, int]] = []
    whites: list[tuple[int, int]] = []
    for r in range(BOARD_SIZE):
        for c in range(BOARD_SIZE):
            if (r, c) == empty_cell:
                continue
            if (r + c // 2) % 2 == 0:
                blacks.append((r, c))
            else:
                whites.append((r, c))
    assert len(blacks) == 112 and len(whites) == 112
    tokens: list[str] = []
    for b_pos, w_pos in zip(blacks, whites):
        tokens.append(_encode_move("B", *b_pos))
        tokens.append(_encode_move("W", *w_pos))
    return ";".join(tokens), empty_cell


def _validate_response(raw_line: str, occupied: set[tuple[int, int]]) -> tuple[int, int]:
    try:
        obj = json.loads(raw_line)
    except json.JSONDecodeError as exc:
        raise AssertionError(f"Invalid JSON line: {raw_line!r} ({exc})") from exc
    if not isinstance(obj, dict):
        raise AssertionError(f"Expected JSON object, got {type(obj).__name__}: {raw_line!r}")
    row = obj.get("rowIndex")
    col = obj.get("columnIndex")
    if not (_is_exact_int(row) and _is_exact_int(col)):
        raise AssertionError(f"rowIndex and columnIndex must be exact integers, got {raw_line!r}")
    if not (0 <= row < BOARD_SIZE and 0 <= col < BOARD_SIZE):
        raise AssertionError(f"Move ({row}, {col}) is out of range 0..{BOARD_SIZE - 1}")
    if (row, col) in occupied:
        raise AssertionError(f"Move ({row}, {col}) is already occupied")
    return (row, col)


class _AgentSession:
    def __init__(self, command: list[str], use_shell: bool, timeout: float) -> None:
        self.timeout = timeout
        self.stderr_lines: list[str] = []
        self._stdout_queue: queue.Queue[Optional[str]] = queue.Queue()
        popen_cmd: Any = command[0] if use_shell else command
        self.proc = subprocess.Popen(
            popen_cmd,
            shell=use_shell,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=subprocess.PIPE,
            text=True,
            encoding="utf-8",
            bufsize=1,
        )
        assert self.proc.stdin is not None
        assert self.proc.stdout is not None
        assert self.proc.stderr is not None
        self._stdout_thread = threading.Thread(target=self._read_stdout, daemon=True)
        self._stderr_thread = threading.Thread(target=self._read_stderr, daemon=True)
        self._stdout_thread.start()
        self._stderr_thread.start()

    def _read_stdout(self) -> None:
        assert self.proc.stdout is not None
        for line in self.proc.stdout:
            self._stdout_queue.put(line.rstrip("\r\n"))
        self._stdout_queue.put(None)

    def _read_stderr(self) -> None:
        assert self.proc.stderr is not None
        for line in self.proc.stderr:
            self.stderr_lines.append(line.rstrip("\r\n"))

    def ask(self, command: str, chessboard: str) -> tuple[str, float]:
        assert self.proc.stdin is not None
        payload = json.dumps(
            {
                "command": command,
                "rows": BOARD_SIZE,
                "columns": BOARD_SIZE,
                "chessboard": chessboard,
            },
            separators=(",", ":"),
        )
        started = time.monotonic()
        try:
            self.proc.stdin.write(payload + "\n")
            self.proc.stdin.flush()
        except BrokenPipeError as exc:
            raise AssertionError("Agent closed stdin before receiving request") from exc

        try:
            line = self._stdout_queue.get(timeout=self.timeout)
        except queue.Empty as exc:
            raise AssertionError(
                f"Timed out after {self.timeout:.1f}s waiting for stdout line (did you flush stdout?)"
            ) from exc
        if line is None:
            code = self.proc.poll()
            raise AssertionError(f"Agent exited without responding (exit code {code})")
        return line, (time.monotonic() - started) * 1000.0

    def close_and_wait(self) -> tuple[int, list[str]]:
        if self.proc.stdin is not None and not self.proc.stdin.closed:
            self.proc.stdin.close()
        grace = min(self.timeout, 5.0)
        try:
            code = self.proc.wait(timeout=grace)
        except subprocess.TimeoutExpired as exc:
            self.terminate()
            raise AssertionError(f"Agent did not exit within {grace:.1f}s after stdin EOF") from exc
        self._stdout_thread.join(timeout=1.0)
        self._stderr_thread.join(timeout=1.0)
        extra: list[str] = []
        while True:
            try:
                item = self._stdout_queue.get_nowait()
            except queue.Empty:
                break
            if item is not None:
                extra.append(item)
        return code, extra

    def terminate(self) -> None:
        if self.proc.poll() is None:
            self.proc.terminate()
            try:
                self.proc.wait(timeout=2.0)
            except subprocess.TimeoutExpired:
                self.proc.kill()
                self.proc.wait(timeout=2.0)
        self._stderr_thread.join(timeout=0.5)


def verify_agent(command: list[str], *, use_shell: bool = False, timeout: float = 10.0) -> bool:
    """Run protocol compliance checks against one persistent agent process."""
    checks_passed = 0
    total_checks = 5
    session: Optional[_AgentSession] = None

    def report_pass(name: str, detail: str) -> None:
        nonlocal checks_passed
        checks_passed += 1
        print(f"PASS  [{checks_passed}/{total_checks}] {name}: {detail}")

    def report_fail(name: str, reason: str) -> None:
        print(f"FAIL  {name}: {reason}")
        if session is not None and session.stderr_lines:
            print("  agent stderr (last 10 lines):")
            for err_line in session.stderr_lines[-10:]:
                print(f"    {err_line}")

    try:
        session = _AgentSession(command, use_shell, timeout)

        # 1. Opening move on empty board (NEXT_BLACK)
        line, ms = session.ask("NEXT_BLACK", "")
        r1, c1 = _validate_response(line, set())
        report_pass("opening_black", f"({r1}, {c1}) in {ms:.1f}ms")

        # 2. Reply on same process as White (persistence + occupied check)
        mid_board = "B[77]"
        occupied_mid = {(7, 7)}
        if (r1, c1) != (7, 7):
            mid_board = f"{_encode_move('B', r1, c1)};W[77]"
            occupied_mid = {(r1, c1), (7, 7)}
            line, ms = session.ask("NEXT_BLACK", mid_board)
        else:
            line, ms = session.ask("NEXT_WHITE", mid_board)
        r2, c2 = _validate_response(line, occupied_mid)
        report_pass("persistence_and_occupancy", f"({r2}, {c2}) in {ms:.1f}ms")

        # 3. Alternate side with hex coordinates a..e (mirror-match + hex decoding)
        hex_board = "B[96];W[a5];B[a4];W[95];B[0e]"
        hex_occupied = {(9, 6), (10, 5), (10, 4), (9, 5), (0, 14)}
        line, ms = session.ask("NEXT_WHITE", hex_board)
        r3, c3 = _validate_response(line, hex_occupied)
        report_pass("hex_coords_and_white_turn", f"({r3}, {c3}) in {ms:.1f}ms")

        # 4. Nearly full non-winning 224-stone board with one legal cell (14, 12)
        full_board, only_empty = _build_nearly_full_board()
        full_occupied = {
            (r, c) for r in range(BOARD_SIZE) for c in range(BOARD_SIZE) if (r, c) != only_empty
        }
        line, ms = session.ask("NEXT_BLACK", full_board)
        r4, c4 = _validate_response(line, full_occupied)
        report_pass("single_legal_move", f"({r4}, {c4}) in {ms:.1f}ms")

        # 5. Clean exit on stdin EOF with no stray stdout lines
        code, extra_stdout = session.close_and_wait()
        if code != 0:
            raise AssertionError(f"Expected exit code 0 on EOF, got {code}")
        if extra_stdout:
            raise AssertionError(f"Unexpected trailing stdout lines: {extra_stdout!r}")
        report_pass("clean_eof_shutdown", "exited 0 with clean stdout")
        return True
    except (AssertionError, OSError) as exc:
        if session is not None:
            session.terminate()
        step_names = [
            "opening_black",
            "persistence_and_occupancy",
            "hex_coords_and_white_turn",
            "single_legal_move",
            "clean_eof_shutdown",
        ]
        failed_name = step_names[min(checks_passed, len(step_names) - 1)]
        report_fail(failed_name, str(exc))
        return False
    finally:
        if session is not None:
            session.terminate()


def _parse_args(argv: Optional[list[str]] = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Verify a Gomoku Battle external agent against the stdio NDJSON protocol."
    )
    parser.add_argument(
        "--timeout",
        type=float,
        default=10.0,
        help="Per-move response timeout in seconds (default: 10)",
    )
    parser.add_argument(
        "--cmd",
        default=None,
        help="Run a single shell command string (e.g. --cmd 'python3 examples/random_bot.py')",
    )
    parser.add_argument(
        "command",
        nargs=argparse.REMAINDER,
        help="Agent executable and arguments (e.g. python3 examples/random_bot.py)",
    )
    return parser.parse_args(argv)


def main(argv: Optional[list[str]] = None) -> int:
    args = _parse_args(argv)
    if args.timeout <= 0:
        print("Error: --timeout must be positive", file=sys.stderr)
        return 2

    cmd = list(args.command)
    if cmd and cmd[0] == "--":
        cmd = cmd[1:]

    if args.cmd and cmd:
        print("Error: specify either --cmd or positional command arguments, not both", file=sys.stderr)
        return 2
    if args.cmd:
        ok = verify_agent([args.cmd], use_shell=True, timeout=args.timeout)
        return 0 if ok else 1
    if not cmd:
        print("Usage: verify_agent.py [--timeout SEC] (--cmd 'CMD' | CMD [ARG ...])", file=sys.stderr)
        return 2

    use_shell = len(cmd) == 1 and any(ch.isspace() for ch in cmd[0]) and not os.path.exists(cmd[0])
    ok = verify_agent(cmd, use_shell=use_shell, timeout=args.timeout)
    return 0 if ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
