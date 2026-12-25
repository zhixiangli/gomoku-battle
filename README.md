# Gomoku Battle

[![CI](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-green.svg)](LICENSE)
[![Java 25](https://img.shields.io/badge/Java-25-orange.svg)](https://adoptium.net/)
[![JavaFX 25 LTS](https://img.shields.io/badge/JavaFX-25%20LTS-blue.svg)](https://openjfx.io/)

English | [中文](README_zh.md)

Gomoku Battle is an Apache-2.0 Java and Python Gomoku (five-in-a-row) AI arena that runs human players, built-in Alpha-Beta Search, AlphaZero, and custom agents in any language over a line-oriented stdio JSON protocol.

<p align="center"><img src="assets/black-alphabetasearch-vs-white-alphazero.svg" alt="Black (Alpha-Beta Search) vs White (AlphaZero) replay" width="460" /></p>

## Quick Start

`./build.sh` runs the bundled Maven Wrapper (`./mvnw --batch-mode clean package`, falling back to `mvn` on `PATH` if `./mvnw` is not executable), executing tests and copying the runnable `dashboard`, `console`, and `alphabetasearch` fat JARs into `bin/`.

> **Note on `battle.properties`:** Configure any number of named agents with `agent.<id>.cmd` (required) and optional `agent.<id>.name`. AlphaZero is optional (comment it out or omit it for Java-only setups). Subprocesses are spawned lazily on the first turn a side is asked to move.

### Option A — Java-only (Human vs Alpha-Beta)

Prerequisites:
- Java **25** (pinned in `.java-version`)
- Maven Wrapper (`./mvnw` on Linux/macOS, `mvnw.cmd` on Windows; uses Apache Maven 3.9.16 automatically, falling back to `mvn` 3.9+ on `PATH`)
- Bash (`build.sh`, `battle.sh`) on Linux/macOS, or PowerShell 5.1+ (`battle.ps1`) on Windows

1. Clone and build without the AlphaZero submodule:

```bash
git clone https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
```

On Windows PowerShell:

```powershell
.\mvnw.cmd --batch-mode clean package
New-Item -ItemType Directory -Force -Path bin | Out-Null
Copy-Item -Force gomoku-battle-*\target\gomoku-battle-*-jar-with-dependencies.jar bin\
```

2. Launch the JavaFX dashboard directly with `battle.properties` (skip `-p`, which only checks the AlphaZero adapter):

```bash
./battle.sh -c battle.properties
```

On Windows PowerShell:

```powershell
.\battle.ps1 -c battle.properties
```

The dashboard defaults to **Human** (Black) vs **Alpha-Beta Search** (White), so you can click the board and play immediately without initializing AlphaZero. You can also test a Python starter bot directly or verify protocol compliance with `scripts/verify_agent.py`:

```bash
python3 scripts/verify_agent.py python3 examples/greedy_bot.py
```

### Option B — With AlphaZero

Prerequisites (in addition to Java 25 and a POSIX shell):
- Python **3.12+** and [`uv`](https://docs.astral.sh/uv/)
- The [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) submodule
- A trained `.pt` checkpoint matching `GomokuConfig.save_checkpoint_path` (the submodule includes `gomoku_15_15/data/model*.pt`)

1. Clone with submodules, build, run preflight, and launch:

```bash
git clone --recurse-submodules https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
./battle.sh -p -c battle.properties
./battle.sh -c battle.properties
```

If you already cloned without `--recurse-submodules`, initialize the submodule first:

```bash
git submodule update --init --recursive
```

`./battle.sh -p -c battle.properties` executes `agent.alphazero.cmd --preflight` without starting a match and verifies that `gomoku_15_15/config.py` and a matching `*.pt` checkpoint are present. Expected output on success:

```text
AlphaZero preflight passed: <repo-path>/alphazero-board-games/./gomoku_15_15/data/model*.pt
Battle preflight passed
```

2. Run headless matches or tournaments (no JavaFX UI):

```bash
./battle.sh -d -c battle.properties --games 10 --black alphabeta --white alphazero --swap-sides --timeout-ms 120000 --log-out log/match.jsonl
```

When `--games` is set, the runner plays `N` games, prints a Markdown Elo scoreboard (initial 1500, K=32) to `stdout` (logs go to `stderr` and `log/gomoku-battle-console.log`), writes one JSONL record per game to `--log-out`, counts `AGENT_FAILURE` as a forfeit loss for the failing side, and exits `0` cleanly. Running `./battle.sh -d -c battle.properties` with no tournament flags loops until `Ctrl+C` or `AGENT_FAILURE` (exiting `0` cleanly instead of hanging).

### Launch Script Options & Configuration

`./battle.sh` (Linux/macOS) and `.\battle.ps1` (Windows) accept:
- `-c VALUE`: path to the player properties file (required)
- `-d`: run `gomoku-battle-console` without the JavaFX UI
- `-p`: run AlphaZero preflight validation and exit
- `-h`: display usage help

Headless tournament options (forwarded when `-d` is set):
- `--games N`: number of games to play (defaults to `1` when another tournament flag is provided)
- `--black AGENT` / `--white AGENT`: agent id or display name (defaults to `alphabeta` vs `alphazero`, or the first configured AI agents)
- `--swap-sides`: alternate Black and White each game
- `--timeout-ms MS`: per-move agent response timeout in milliseconds (default: `120000`)
- `--log-out PATH`: write one JSONL record per completed game:
  `{"game":1,"black":"...","white":"...","result":"BLACK_WIN|WHITE_WIN|GAME_DRAW|AGENT_FAILURE","winner":"...","sgf":"B[77];W[00];..."}`

Default [`battle.properties`](battle.properties):

```properties
agent.alphabeta.name=Alpha-Beta Search
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar

agent.alphazero.name=AlphaZero
agent.alphazero.cmd=uv run --project alphazero-board-games python gomoku-battle-alphazero/alphazero_adapter.py --simulation-num=5000

# Optional example bots (uncomment to enable):
# agent.random.name=Random Bot
# agent.random.cmd=python3 examples/random_bot.py
# agent.greedy.name=Greedy Bot
# agent.greedy.cmd=python3 examples/greedy_bot.py
```

- `agent.<id>.cmd` (required per id): shell command launched for that agent (`human` is reserved).
- `agent.<id>.name` (optional): display label in the dashboard and scoreboard (defaults to `Alpha-Beta Search` for `alphabeta`, `AlphaZero` for `alphazero`, or `<id>`).
- `alphazero_adapter.py` accepts `--simulation-num=<N>`, `--checkpoint=<prefix-or-.pt>`, and `--preflight`. Logs are written to `log/alphazero.log`.
- In the dashboard UI, each side (Black and White) can be set independently to **Human** or any configured agent. Changing either selector immediately starts a new game.

## Project Modules

| Module | Description |
|---|---|
| `gomoku-battle-core` | 15×15 board model, freestyle win/draw referee (`GameReferee`), pattern utilities, listener-based service (no JavaFX dependency), and hex history formatter (`GomokuFormatter`) |
| `gomoku-battle-console` | Match coordinator (`ConsoleMaster`), headless tournament runner (`ConsoleBootstrap`), Elo scoreboard, stdio process wrapper (`ConsoleProcess`), and NDJSON protocol parser (no JavaFX dependency) |
| `gomoku-battle-dashboard` | JavaFX desktop UI for visualizing games and choosing per-side players |
| `gomoku-battle-alphabetasearch` | Built-in Java Alpha-Beta Search agent (`AlphaBetaSearchAgent`, depth 7, top 10 candidates within distance 2; no JavaFX dependency) |
| `gomoku-battle-alphazero` | Python adapter (`alphazero_adapter.py`) bridging [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) (MCTS + neural network) to the stdio JSON protocol |
| `examples` | Starter agents using only the Python 3 standard library: [`random_bot.py`](examples/random_bot.py), [`greedy_bot.py`](examples/greedy_bot.py), and [`llm_bot.py`](examples/llm_bot.py) (BYOK) |
| `scripts` | Protocol compliance verifier ([`verify_agent.py`](scripts/verify_agent.py)) |

## AI Agent Protocol (stdio NDJSON)

`ConsoleMaster` communicates with each external agent over **UTF-8, newline-delimited JSON (NDJSON)** on `stdin` and `stdout` — one JSON object per line.

- **Flush `stdout` after every response** (for example `print(..., flush=True)` in Python), or the arena blocks waiting for the newline.
- **Keep `stdout` strictly for JSON moves.** Write diagnostics to `stderr` or a file; `ConsoleProcess` drains `stderr` on a background daemon thread so child processes do not stall on a full pipe.

### Request

| Field | Type | Description |
|---|---|---|
| `command` | string | `"NEXT_BLACK"` or `"NEXT_WHITE"` |
| `rows` | integer | Board row count; always `15` |
| `columns` | integer | Board column count; always `15` |
| `chessboard` | string | Full move history in play order using a **custom 0-indexed hex** format (not standard SGF) |

**Board encoding (`chessboard`) — NOT standard SGF:**
- Empty board (opening move): `""`.
- Non-empty board: `;`-delimited 5-character tokens `P[rc]`, with no parentheses and no leading or trailing `;`.
- `P` is `B` (Black) or `W` (White), always starting with `B` and strictly alternating (`B`, `W`, `B`, `W`, ...).
- `r` (row) and `c` (column) are single **0-indexed hexadecimal digits** `0`–`9`, `a`–`e` (`0` = 0, ..., `9` = 9, `a` = 10, `b` = 11, `c` = 12, `d` = 13, `e` = 14) — **row first, then column**.
- Despite the internal helper name `GomokuFormatter.toSGF`, do not pass this string to a standard SGF parser (standard SGF uses `a`–`o` column-then-row wrapped in `(;...)`).

Opening request:

```json
{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":""}
```

Mid-game request (Black `(9, 6)`, White `(10, 5)`, Black `(10, 4)`, White `(9, 5)`):

```json
{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":"B[96];W[a5];B[a4];W[95]"}
```

### Response

| Field | Type | Description |
|---|---|---|
| `rowIndex` | integer | Exact integer row index in `0..14` (JSON number, not a string) |
| `columnIndex` | integer | Exact integer column index in `0..14` (JSON number, not a string) |

The returned cell must be unoccupied. Sample response:

```json
{"rowIndex":7,"columnIndex":7}
```

### Subprocess Lifecycle & Timeouts

- **Shell launch:** Each command runs via `sh -c "exec <command>"` on Unix or `cmd.exe /c <command>` on Windows in `ConsoleProcess`.
- **Lazy, persistent per game:** A subprocess starts on the first turn its side needs a move and stays alive across all turns in that game.
- **Shared by command string:** `ConsoleMaster` caches active processes keyed by the exact command string. If both sides use the same command (mirror match), a single process receives both `NEXT_BLACK` and `NEXT_WHITE` requests — inspect `command` and `chessboard` on every turn instead of caching a fixed color.
- **Restart on new game:** Starting a new game closes all active agent subprocesses before spawning fresh ones for the next game.
- **Timeouts:**
  - **Response timeout:** `2` minutes per move (`DEFAULT_RESPONSE_TIMEOUT`). On timeout, the process is closed and the game fails.
  - **Close timeout:** `2` seconds (`CLOSE_TIMEOUT`) waiting after `Process.destroy()`, followed by `Process.destroyForcibly()` (and up to `2` more seconds) if still alive.
- **Error handling:** Malformed JSON, non-integer or out-of-range coordinates, occupied cells, timeouts, or premature process exit transition the game to `AGENT_FAILURE`.

### Game Rules

- **Board size:** Fixed 15×15 (`GomokuConst.CHESSBOARD_SIZE = 15`); Black moves first.
- **Win condition (freestyle `>= 5`):** `GameReferee.isWin` counts `>= 5` consecutive stones horizontally, vertically, or diagonally (`GomokuConst.CONSECUTIVE_NUM = 5`). Overlines (6 or more in a row) count as a win. Renju forbidden moves (3-3, 4-4) and Swap2 are not enforced.
- **Draw:** All 225 intersections are occupied with no winning line.

### Reference Agents

| Agent | Language | Entry Point | Notes |
|---|---|---|---|
| Random Bot | Python 3.9+ (stdlib) | [`examples/random_bot.py`](examples/random_bot.py) | ~33-line starter bot decoding `B[rc];W[rc]` and picking a random empty cell |
| Greedy Bot | Python 3.9+ (stdlib) | [`examples/greedy_bot.py`](examples/greedy_bot.py) | Immediate win/block plus open/half-open line scoring with center tie-breaking |
| LLM Bot (BYOK) | Python 3.9+ (stdlib) | [`examples/llm_bot.py`](examples/llm_bot.py) | OpenAI-compatible Chat Completions template (`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`) |
| Alpha-Beta Search | Java | [`AlphaBetaSearchAgent.java`](gomoku-battle-alphabetasearch/src/main/java/com/zhixiangli/gomoku/alphabetasearch/AlphaBetaSearchAgent.java) | Built-in baseline extending `ConsoleAgent` |
| AlphaZero | Python 3 | [`alphazero_adapter.py`](gomoku-battle-alphazero/alphazero_adapter.py) | Adapter for [alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) (`--simulation-num`, `--checkpoint`, `--preflight`) |

To connect your own bot, add `agent.<id>.name` and `agent.<id>.cmd` in `battle.properties`, verify it with `python3 scripts/verify_agent.py <command>`, and select it in the dashboard UI or via `--black` / `--white`.

## Running Tests

Java unit tests (run via Maven Surefire across all modules using the bundled Maven Wrapper):

```bash
./mvnw --batch-mode test
```

To compile, run tests, and package the runnable fat JARs into `bin/` (as CI does):

```bash
./build.sh
```

Python adapter tests (requires the initialized `alphazero-board-games` submodule and its Python dependencies; `--ignore` skips the submodule's own test suite):

```bash
pytest --ignore=alphazero-board-games
```

GitHub Actions CI (`.github/workflows/ci.yml`) runs a cross-platform matrix across `ubuntu-latest`, `macos-latest`, and `windows-latest` (Java build/package, check that headless JARs exclude JavaFX classes, script syntax/smoke checks, stdlib Python tests, `verify_agent.py` against `random_bot.py` and `greedy_bot.py`, and a 2-game headless tournament smoke test), plus an `alphazero` job on `ubuntu-latest` that initializes the submodule and runs `python -m pytest --ignore=alphazero-board-games`.

## Comparison

| Project | License | Language / Runtime | Role | Protocol & Rules | Activity (checked 2026-12) |
|---|---|---|---|---|---|
| `gomoku-battle` (this repo) | Apache-2.0 | Java 25 + JavaFX 25 (optional Python 3.12 + PyTorch via `uv`) | Cross-language arena (JavaFX UI + headless console) with Alpha-Beta & AlphaZero adapter | Stdio NDJSON with custom 0-indexed hex history; 15×15 freestyle (`>= 5`) | Active (no tagged release yet) |
| [Piskvork](https://github.com/plastovicka/Piskvork) / [Gomocup](https://gomocup.org/) | GNU GPL (per `piskvork.txt`; version unspecified) | C++ (Windows GUI) | Standard Gomoku/Renju GUI and tournament manager for Gomocup engines | Gomocup text protocol (`START`, `BEGIN`, `TURN`, `BOARD`, `INFO`); freestyle, Renju, Caro, timers, undo/redo, skins | Latest commit 2025-06-19 |
| [junxiaosong/AlphaZero_Gomoku](https://github.com/junxiaosong/AlphaZero_Gomoku) | MIT | Python (Theano/Lasagne default; optional PyTorch, TF, Keras) | Standalone AlphaZero tutorial and training scripts | In-process Python `Player` class; configurable board (ships 6×6 and 8×8 models); terminal UI | Latest commit 2024-04-24 |
| [dotb1ue/rapfi](https://github.com/dotb1ue/rapfi) (formerly `dhbloo/rapfi`) | GPL-3.0 | C++ (CPU) | Standalone Gomoku/Renju playing and analysis engine (not an arena GUI) | Piskvork/Gomocup protocol with Yixin extensions; Freestyle, Standard, and Renju | Release `250615` (2025-06-15); active commits |

## When NOT to Use / Limitations

- **Freestyle 15×15 only:** Board size is fixed at 15×15 with freestyle `>= 5` wins; use Piskvork or Rapfi if you need Renju forbidden moves, Standard exact-5, Caro, Swap2, or custom board dimensions.
- **Not Gomocup-compatible:** Agents speak a custom stdio NDJSON protocol instead of the Piskvork/Gomocup protocol, so existing Gomocup binaries cannot plug in directly without an adapter.
- **Two-agent tournament CLI:** `--black` and `--white` run head-to-head series (with optional `--swap-sides`); full multi-agent round-robin or Swiss scheduling is not built in yet.

## FAQ

### Can I run Gomoku Battle with Java only (without PyTorch or the AlphaZero submodule)?

Yes. Follow Option A above: clone without `--recurse-submodules`, build (`./build.sh` on Unix or `mvnw.cmd` on Windows), and run `./battle.sh -c battle.properties` (or `.\battle.ps1 -c battle.properties`). AlphaZero is optional and the dashboard defaults to **Human** (Black) vs **Alpha-Beta Search** (White).

### Why does my SGF parser reject the `chessboard` string?

Because it is a custom format, not standard SGF. Despite the internal method name `GomokuFormatter.toSGF`, `chessboard` encodes moves as `;`-separated `P[rc]` tokens using 0-indexed hex digits `0`–`9` and `a`–`e` in **row-then-column** order (`""` for an empty board), rather than standard SGF's `(;B[aa]...)` column-then-row `a`–`o` format.

### How do I connect a custom bot written in another language?

Write an executable that reads one JSON line per turn from `stdin`, prints `{"rowIndex":r,"columnIndex":c}\n` to `stdout`, and flushes immediately. Add `agent.<id>.name` and `agent.<id>.cmd` in `battle.properties`, check it with `python3 scripts/verify_agent.py <command>`, and pick it in the UI or via `--black` / `--white`. See [`examples/random_bot.py`](examples/random_bot.py) and [`examples/greedy_bot.py`](examples/greedy_bot.py).

### Why does my bot hang after returning its first move?

Check two things: (1) flush `stdout` after every JSON line (`flush=True` in Python), because `ConsoleProcess` waits on `BufferedReader.readLine()` over a pipe where stdout is block-buffered by default; (2) write any logging to `stderr` or a file instead of `stdout`.

### Does Gomoku Battle enforce Renju forbidden moves or forbid overlines?

No. `GameReferee.isWin` checks `>= 5` consecutive stones in any direction (freestyle Gomoku), so overlines of 6 or more count as a win and 3-3 / 4-4 moves are allowed.

### How do I run matches without the UI or verify the AlphaZero setup?

Run `./battle.sh -p -c battle.properties` to verify that the `alphazero-board-games` submodule and `*.pt` checkpoint are present, and `./battle.sh -d -c battle.properties` to run headless matches between the two configured agents.

## Related & Write-up

- **AlphaZero engine:** [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games)
- **Write-up:** [I Built an AI Arena and Trained AlphaZero to Play Gomoku — Here's How](https://dev.to/zhixiangli/i-built-an-ai-arena-and-trained-alphazero-to-play-gomoku-heres-how-588m)
- **Contributing:** See [CONTRIBUTING.md](CONTRIBUTING.md)
- **More projects:** [github.com/zhixiangli](https://github.com/zhixiangli)

## License

Licensed under [Apache-2.0](LICENSE).
