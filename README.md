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

> **Note on `battle.properties`:** `PlayerProperties` currently requires **both** `agent.alphabeta.cmd` and `agent.alphazero.cmd` to be non-blank at startup. Subprocesses are spawned lazily on the first turn a side is asked to move.

### Option A — Java-only (Human vs Alpha-Beta)

Prerequisites:
- Java **25** (pinned in `.java-version`)
- Maven Wrapper (`./mvnw`, bundled and executable; uses Apache Maven 3.9.16 automatically, falling back to `mvn` 3.9+ on `PATH`)
- POSIX shell (`sh` / `bash`)
- Python **3.9+** (if using the bundled `examples/random_bot.py` placeholder below)

1. Clone and build without the AlphaZero submodule:

```bash
git clone https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
```

2. Create a local config file that satisfies `agent.alphazero.cmd` with a lightweight placeholder such as [`examples/random_bot.py`](examples/random_bot.py) (no PyTorch or submodule required):

```bash
cat <<'EOF' > battle-local.properties
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar
agent.alphazero.cmd=python3 examples/random_bot.py
EOF
```

3. Launch the JavaFX dashboard (skip `-p`, which only checks the AlphaZero adapter):

```bash
./battle.sh -c battle-local.properties
```

In the dashboard dropdowns, Black defaults to **Alpha-Beta Search** and White defaults to **AlphaZero**. Select **Human** and **Alpha-Beta Search** (for example, switch Black to **Human** and White to **Alpha-Beta Search**), then click the board to play. You can also test the placeholder bot directly without launching the UI:

```bash
printf '{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":"B[96];W[a5];B[a4];W[95]"}\n' | python3 examples/random_bot.py
```

Example output (exact coordinates vary randomly across unoccupied cells in `0..14`):

```json
{"rowIndex":7,"columnIndex":7}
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

2. Run in headless mode (no JavaFX UI):

```bash
./battle.sh -d -c battle.properties
```

Headless mode starts `ConsoleBootstrap` immediately with Black = `agent.alphabeta.cmd` and White = `agent.alphazero.cmd`, automatically restarting after each win or draw until stopped with `Ctrl+C`.

### Launch Script Options & Configuration

`./battle.sh` accepts:
- `-c VALUE`: path to the player properties file (required)
- `-d`: run `gomoku-battle-console` without the JavaFX UI
- `-p`: run AlphaZero preflight validation and exit
- `-h`: display usage help

Default [`battle.properties`](battle.properties):

```properties
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar
agent.alphazero.cmd=uv run --project alphazero-board-games python gomoku-battle-alphazero/alphazero_adapter.py --simulation-num=5000
```

- `agent.alphabeta.cmd`: shell command launched when a side is set to **Alpha-Beta Search**.
- `agent.alphazero.cmd`: shell command launched when a side is set to **AlphaZero** (pass `--simulation-num=<N>` to adjust MCTS simulations per move; default is `5000`). The adapter writes its own logs to `log/alphazero.log` (overwritten each run).
- In the dashboard UI, each side (Black and White) can be set independently to **Human**, **Alpha-Beta Search**, or **AlphaZero**. Changing either selector immediately starts a new game.

## Project Modules

| Module | Description |
|---|---|
| `gomoku-battle-core` | 15×15 board model, freestyle win/draw referee (`GameReferee`), pattern utilities, and hex history formatter (`GomokuFormatter`) |
| `gomoku-battle-console` | Match coordinator (`ConsoleMaster`), headless runner (`ConsoleBootstrap`), stdio process wrapper (`ConsoleProcess`), and NDJSON protocol parser |
| `gomoku-battle-dashboard` | JavaFX desktop UI for visualizing games and choosing per-side players |
| `gomoku-battle-alphabetasearch` | Built-in Java Alpha-Beta Search agent (`AlphaBetaSearchAgent`, depth 7, top 10 candidates within distance 2) |
| `gomoku-battle-alphazero` | Python adapter (`alphazero_adapter.py`) bridging [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) (MCTS + neural network) to the stdio JSON protocol |
| `examples` | Minimal starter agent ([`examples/random_bot.py`](examples/random_bot.py)) using only the Python 3 standard library |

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

- **Shell launch:** Each command runs via `sh -c "exec <command>"` in `ConsoleProcess`.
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
| Alpha-Beta Search | Java | [`AlphaBetaSearchAgent.java`](gomoku-battle-alphabetasearch/src/main/java/com/zhixiangli/gomoku/alphabetasearch/AlphaBetaSearchAgent.java) | Built-in baseline extending `ConsoleAgent` |
| AlphaZero | Python 3 | [`alphazero_adapter.py`](gomoku-battle-alphazero/alphazero_adapter.py) | Adapter for [alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) (`--simulation-num`, `--preflight`) |

To connect your own bot, replace either command in `battle.properties` (for example `agent.alphazero.cmd=python3 examples/random_bot.py`) and select the corresponding slot in the dashboard UI.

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

GitHub Actions CI (`.github/workflows/ci.yml`) runs on every pull request and push to `master` or `main`: checks that `./mvnw` is executable, runs `./build.sh` (test, package, and deploy `bin/gomoku-battle-{dashboard,console,alphabetasearch}-*-jar-with-dependencies.jar`), verifies `100755` executable mode on `mvnw`, `build.sh`, and `battle.sh`, runs syntax checks (`sh -n mvnw` and `bash -n build.sh battle.sh`), runs `./battle.sh` CLI smoke tests (`-h` and missing-config failure), and runs `python -m pytest --ignore=alphazero-board-games`.

## Comparison

| Project | License | Language / Runtime | Role | Protocol & Rules | Activity (checked 2026-12) |
|---|---|---|---|---|---|
| `gomoku-battle` (this repo) | Apache-2.0 | Java 25 + JavaFX 25 (optional Python 3.12 + PyTorch via `uv`) | Cross-language arena (JavaFX UI + headless console) with Alpha-Beta & AlphaZero adapter | Stdio NDJSON with custom 0-indexed hex history; 15×15 freestyle (`>= 5`) | Active (no tagged release yet) |
| [Piskvork](https://github.com/plastovicka/Piskvork) / [Gomocup](https://gomocup.org/) | GNU GPL (per `piskvork.txt`; version unspecified) | C++ (Windows GUI) | Standard Gomoku/Renju GUI and tournament manager for Gomocup engines | Gomocup text protocol (`START`, `BEGIN`, `TURN`, `BOARD`, `INFO`); freestyle, Renju, Caro, timers, undo/redo, skins | Latest commit 2025-06-19 |
| [junxiaosong/AlphaZero_Gomoku](https://github.com/junxiaosong/AlphaZero_Gomoku) | MIT | Python (Theano/Lasagne default; optional PyTorch, TF, Keras) | Standalone AlphaZero tutorial and training scripts | In-process Python `Player` class; configurable board (ships 6×6 and 8×8 models); terminal UI | Latest commit 2024-04-24 |
| [dotb1ue/rapfi](https://github.com/dotb1ue/rapfi) (formerly `dhbloo/rapfi`) | GPL-3.0 | C++ (CPU) | Standalone Gomoku/Renju playing and analysis engine (not an arena GUI) | Piskvork/Gomocup protocol with Yixin extensions; Freestyle, Standard, and Renju | Release `250615` (2025-06-15); active commits |

## When NOT to Use / Limitations

- **Fixed two-slot agent config:** `battle.properties` currently requires both `agent.alphabeta.cmd` and `agent.alphazero.cmd`; dynamic named agent definitions are not supported yet.
- **No tournament manager or Elo yet:** Headless mode (`battle.sh -d`) loops indefinitely until `Ctrl+C` (and pauses on `AGENT_FAILURE` without restarting) — there are no `--games` limits, side-swapping, scoreboard exports, or Elo calculations yet.
- **Freestyle 15×15 only:** Board size is fixed at 15×15 with freestyle `>= 5` wins; use Piskvork or Rapfi if you need Renju forbidden moves, Standard exact-5, Caro, Swap2, or custom board dimensions.
- **Not Gomocup-compatible:** Agents speak a custom stdio NDJSON protocol instead of the Piskvork/Gomocup protocol, so existing Gomocup binaries cannot plug in directly without an adapter.
- **POSIX shell required:** `ConsoleProcess` launches commands through `sh -c "exec ..."` and the helper scripts (`build.sh`, `battle.sh`) are Bash; native Windows execution is not supported yet.

## FAQ

### Can I run Gomoku Battle with Java only (without PyTorch or the AlphaZero submodule)?

Yes. Follow Option A above: clone without `--recurse-submodules`, run `./build.sh`, copy `battle.properties` to a local file with `agent.alphazero.cmd` pointing at a placeholder such as `python3 examples/random_bot.py` (since `PlayerProperties` requires both keys to be non-blank), launch `./battle.sh -c battle-local.properties`, and select **Human** and **Alpha-Beta Search** in the UI.

### Why does my SGF parser reject the `chessboard` string?

Because it is a custom format, not standard SGF. Despite the internal method name `GomokuFormatter.toSGF`, `chessboard` encodes moves as `;`-separated `P[rc]` tokens using 0-indexed hex digits `0`–`9` and `a`–`e` in **row-then-column** order (`""` for an empty board), rather than standard SGF's `(;B[aa]...)` column-then-row `a`–`o` format.

### How do I connect a custom bot written in another language?

Write an executable that reads one JSON line per turn from `stdin`, prints `{"rowIndex":r,"columnIndex":c}\n` to `stdout`, and flushes immediately. Point `agent.alphabeta.cmd` or `agent.alphazero.cmd` at your launch command in `battle.properties` and pick that slot in the UI. See [`examples/random_bot.py`](examples/random_bot.py) for a minimal Python reference.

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
