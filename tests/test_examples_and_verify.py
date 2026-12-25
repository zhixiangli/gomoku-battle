from __future__ import annotations

import importlib.util
import io
import json
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
VERIFY_SCRIPT = REPO_ROOT / "scripts" / "verify_agent.py"
RANDOM_BOT = REPO_ROOT / "examples" / "random_bot.py"
GREEDY_BOT = REPO_ROOT / "examples" / "greedy_bot.py"
LLM_BOT = REPO_ROOT / "examples" / "llm_bot.py"


def _load_module(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[name] = module
    spec.loader.exec_module(module)
    return module


class GreedyBotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.greedy = _load_module("greedy_bot_module", GREEDY_BOT)

    def test_opening_plays_center(self) -> None:
        self.assertEqual((7, 7), self.greedy.choose_move("NEXT_BLACK", 15, 15, ""))

    def test_takes_immediate_winning_move(self) -> None:
        # Black has 4 in a row on row 7: cols 7, 8, 9, a
        board = "B[77];W[66];B[78];W[67];B[79];W[68];B[7a]"
        move = self.greedy.choose_move("NEXT_BLACK", 15, 15, board)
        self.assertIn(move, {(7, 6), (7, 11)})

    def test_takes_gapped_winning_move(self) -> None:
        # Black has B B _ B B on row 5
        board = "B[55];W[00];B[56];W[01];B[58];W[02];B[59]"
        self.assertEqual((5, 7), self.greedy.choose_move("NEXT_BLACK", 15, 15, board))

    def test_blocks_opponent_immediate_four(self) -> None:
        # Black threatens (7, 4) for 5 in a row; White must block
        board = "B[70];W[80];B[71];W[81];B[72];W[82];B[73]"
        self.assertEqual((7, 4), self.greedy.choose_move("NEXT_WHITE", 15, 15, board))

    def test_returns_none_when_board_is_full(self) -> None:
        moves = [
            f"{'B' if (r * 15 + c) % 2 == 0 else 'W'}[{r:x}{c:x}]"
            for r in range(15)
            for c in range(15)
        ]
        self.assertIsNone(self.greedy.choose_move("NEXT_BLACK", 15, 15, ";".join(moves)))


class LlmBotTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.llm = _load_module("llm_bot_module", LLM_BOT)

    def test_parse_move_from_plain_json_and_fenced_block(self) -> None:
        self.assertEqual((7, 7), self.llm.parse_move_from_text('{"rowIndex":7,"columnIndex":7}', 15, 15, set()))
        fenced = 'Sure! Best move:\n```json\n{"rowIndex": 10, "columnIndex": 14}\n```'
        self.assertEqual((10, 14), self.llm.parse_move_from_text(fenced, 15, 15, {(7, 7)}))

    def test_parse_move_rejects_bool_occupied_and_out_of_range(self) -> None:
        for bad in [
            '{"rowIndex": true, "columnIndex": 0}',
            '{"rowIndex": 1.5, "columnIndex": 0}',
            '{"rowIndex": 15, "columnIndex": 0}',
            '{"rowIndex": -1, "columnIndex": 0}',
            '{"rowIndex": 7, "columnIndex": 7}',
            "not json at all",
        ]:
            with self.subTest(bad=bad):
                with self.assertRaises(ValueError):
                    self.llm.parse_move_from_text(bad, 15, 15, {(7, 7)})

    def test_format_board_ascii_marks_hex_coordinates(self) -> None:
        rendered = self.llm.format_board_ascii(15, 15, {(0, 0): "B", (10, 14): "W"})
        lines = rendered.splitlines()
        self.assertIn("0 1 2", lines[0])
        self.assertIn("a ", lines[11])
        self.assertIn("B", lines[1])
        self.assertIn("W", lines[11])

    def test_choose_move_retries_after_invalid_response_without_network(self) -> None:
        replies = iter([
            '{"rowIndex": 7, "columnIndex": 7}',  # occupied -> retry
            '{"rowIndex": 7, "columnIndex": 8}',  # legal
        ])
        seen_urls: list[str] = []

        class FakeResponse:
            def __init__(self, content: str) -> None:
                self._payload = json.dumps({"choices": [{"message": {"content": content}}]}).encode("utf-8")

            def read(self) -> bytes:
                return self._payload

            def __enter__(self) -> "FakeResponse":
                return self

            def __exit__(self, *args: object) -> None:
                return None

        def fake_urlopen(req, timeout=None):
            seen_urls.append(req.full_url)
            self.assertEqual("Bearer test-key", req.get_header("Authorization"))
            return FakeResponse(next(replies))

        move = self.llm.choose_move(
            "NEXT_WHITE",
            15,
            15,
            "B[77]",
            base_url="https://api.openai.com/v1",
            api_key="test-key",
            model="gpt-4o-mini",
            timeout=5.0,
            max_retries=2,
            urlopen=fake_urlopen,
        )
        self.assertEqual((7, 8), move)
        self.assertEqual(["https://api.openai.com/v1/chat/completions"] * 2, seen_urls)

    def test_rejects_non_http_base_url_and_missing_default_key(self) -> None:
        with self.assertRaises(ValueError):
            self.llm.request_completion(
                [],
                base_url="file:///etc/passwd",
                api_key="k",
                model="m",
                timeout=1.0,
            )

        stderr = io.StringIO()
        code = self.llm.main(
            [],
            env={},
            stdin=io.StringIO('{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":""}\n'),
            stdout=io.StringIO(),
            stderr=stderr,
        )
        self.assertNotEqual(0, code)
        self.assertIn("OPENAI_API_KEY", stderr.getvalue())


class VerifyAgentTests(unittest.TestCase):
    def _run_verify(self, *args: str) -> subprocess.CompletedProcess[str]:
        return subprocess.run(
            [sys.executable, str(VERIFY_SCRIPT), "--timeout", "5", *args],
            capture_output=True,
            text=True,
            check=False,
        )

    def test_verify_passes_random_and_greedy_bots(self) -> None:
        for bot in (RANDOM_BOT, GREEDY_BOT):
            with self.subTest(bot=bot.name):
                res = self._run_verify(sys.executable, str(bot))
                self.assertEqual(0, res.returncode, f"stdout:\n{res.stdout}\nstderr:\n{res.stderr}")
                self.assertIn("PASS", res.stdout)

    def test_verify_fails_on_occupied_or_bool_or_unflushed_bot(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            bad_bots = {
                "occupied.py": "import sys\nfor _ in sys.stdin:\n print('{\"rowIndex\":7,\"columnIndex\":7}', flush=True)\n",
                "bool.py": "import sys\nfor _ in sys.stdin:\n print('{\"rowIndex\":true,\"columnIndex\":0}', flush=True)\n",
                "oob.py": "import sys\nfor _ in sys.stdin:\n print('{\"rowIndex\":15,\"columnIndex\":0}', flush=True)\n",
                "garbage.py": "import sys\nfor _ in sys.stdin:\n print('hello world', flush=True)\n",
                "exit_early.py": "import sys\nsys.exit(1)\n",
            }
            for filename, source in bad_bots.items():
                path = Path(tmp) / filename
                path.write_text(source, encoding="utf-8")
                with self.subTest(bot=filename):
                    res = self._run_verify(sys.executable, str(path))
                    self.assertEqual(1, res.returncode, f"Expected failure for {filename}\n{res.stdout}")
                    self.assertIn("FAIL", res.stdout)


if __name__ == "__main__":
    unittest.main()
