# Gomoku Battle

[![CI](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-green.svg)](LICENSE)
[![Java 25](https://img.shields.io/badge/Java-25-orange.svg)](https://adoptium.net/)
[![JavaFX 25 LTS](https://img.shields.io/badge/JavaFX-25%20LTS-blue.svg)](https://openjfx.io/)

English | [中文](README_zh.md)

Gomoku Battle is a cross-platform (Linux, macOS, Windows), Apache-2.0 Gomoku (15×15 freestyle, 5 or more in a row) AI arena with both a JavaFX desktop GUI and a headless Elo tournament CLI. Any bot in any language plugs in over newline-delimited stdio JSON (starter Python bot in ~33 lines), alongside built-in Java Alpha-Beta Search, a [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) adapter, a BYOK LLM template, a protocol verifier, and a static browser replay viewer.

<p align="center"><img src="assets/black-alphabetasearch-vs-white-alphazero.svg" alt="Black (Alpha-Beta Search) vs White (AlphaZero 5,000 sims) 50-move VCF win" width="460" /></p>
<p align="center"><em>Recorded 50-move match: AlphaZero (White, 5,000 MCTS sims) defeats Alpha-Beta Search (Black) via a 5-step continuous-four VCF on D4-D8.</em></p>

## Comparison

| Project | License | Platforms / Stack | Role | Bot Protocol & Rules | Built-in Ecosystem |
| --- | --- | --- | --- | --- | --- |
| **`gomoku-battle`** (this repo) | Apache-2.0 | Linux, macOS, Windows (Java 25 + JavaFX 25; optional Python 3.12 via `uv`) | Cross-language GUI arena + headless Elo CLI + browser replay viewer | Stdio NDJSON with 0-indexed hex history; 15×15 freestyle (5+ in a row) | Alpha-Beta, AlphaZero adapter (connects to #1-ranked pretrained 15×15 weights), Python stdlib starter & LLM bots, `verify_agent.py` |
| [Piskvork](https://github.com/plastovicka/Piskvork) / [Gomocup](https://gomocup.org/) | GNU GPL (version unspecified in `piskvork.txt`) | Windows GUI (C++) | Standard Gomoku/Renju GUI and Gomocup tournament manager | Gomocup text protocol (`START`, `TURN`, `BOARD`, `INFO`); freestyle, Renju, Caro, timers, undo/redo | Broad Gomocup C++ engine ecosystem (latest commit 2025-06-19) |
| [junxiaosong/AlphaZero_Gomoku](https://github.com/junxiaosong/AlphaZero_Gomoku) | MIT | Python (Theano/Lasagne default; optional PyTorch/TF/Keras) | Standalone AlphaZero tutorial and scripts | In-process Python `Player` class; terminal UI | Ships 6×6 and 8×8 models (latest commit 2024-04-24) |
| [dotb1ue/rapfi](https://github.com/dotb1ue/rapfi) | GPL-3.0 | Cross-platform CLI engine (C++) | Standalone playing and analysis engine (not an arena GUI) | Piskvork/Gomocup protocol + Yixin extensions; Freestyle, Standard, Renju | Tournament-grade C++ search/NNUE engine (active; release `250615`) |

Choose `gomoku-battle` when you want a permissive (Apache-2.0), cross-platform GUI + headless Elo arena to test bots in any language over JSON without Windows or Gomocup boilerplate. Choose Piskvork or Rapfi if you need Renju forbidden moves, Standard exact-5, Caro, Swap2, or native Gomocup C++ engines.

## Quick Start

### Option A: Java-only (Human vs. Alpha-Beta)

Requires Java **25** (pinned in `.java-version`). The bundled Maven Wrapper (`./mvnw` / `mvnw.cmd`, Apache Maven 3.9.16) handles the build automatically.

```bash
git clone https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh                        # Runs tests and copies runnable fat JARs into bin/
./battle.sh -c battle.properties  # Launches JavaFX UI (Human Black vs. Alpha-Beta White)
```

On Windows PowerShell:

```powershell
.\mvnw.cmd --batch-mode clean package
New-Item -ItemType Directory -Force -Path bin | Out-Null
Copy-Item -Force gomoku-battle-*\target\gomoku-battle-*-jar-with-dependencies.jar bin\
.\battle.ps1 -c battle.properties
```

Test protocol compliance of any bot directly (no Java build required):

```bash
python3 scripts/verify_agent.py python3 examples/greedy_bot.py
```

### Option B: With AlphaZero and Headless Tournaments

Requires Python **3.12+**, [`uv`](https://docs.astral.sh/uv/), and the [`alphazero-board-games`](https://github.com/zhixiangli/alphazero-board-games) submodule (which ships a pretrained 15×15 `.pt` checkpoint).

```bash
git clone --recurse-submodules https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
./battle.sh -p -c battle.properties   # Preflight check (verifies submodule + .pt checkpoint)
./battle.sh -c battle.properties      # Launch GUI with AlphaZero available
```

If you cloned without `--recurse-submodules`, run `git submodule update --init --recursive` first.

Run headless matches with Elo scoring (initial `1500`, `K=32`, Markdown table to `stdout`, JSONL game logs to `--log-out`):

```bash
./battle.sh -d -c battle.properties --games 10 --black alphabeta --white alphazero --swap-sides --timeout-ms 120000 --log-out log/match.jsonl
```

### Configuration and CLI Flags

Configure any number of agents in [`battle.properties`](battle.properties) using `agent.<id>.cmd` (required; `human` is reserved) and optional `agent.<id>.name`. Subprocesses launch lazily on their first turn, so AlphaZero is optional.

```properties
agent.alphabeta.name=Alpha-Beta Search
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar

agent.alphazero.name=AlphaZero
agent.alphazero.cmd=uv run --project alphazero-board-games python gomoku-battle-alphazero/alphazero_adapter.py --simulation-num=5000

# Optional stdlib Python bots:
# agent.random.name=Random Bot
# agent.random.cmd=python3 examples/random_bot.py
# agent.greedy.name=Greedy Bot
# agent.greedy.cmd=python3 examples/greedy_bot.py
```

`./battle.sh` / `.\battle.ps1` flags:

| Flag | Meaning |
| --- | --- |
| `-c PATH` | Player properties file (required) |
| `-d` | Run headless (`gomoku-battle-console`, no JavaFX) |
| `-p` | Run AlphaZero `--preflight` check and exit |
| `--games N` | Number of headless games (defaults to `1` if another tournament flag is set; omitted runs until `Ctrl+C` or `AGENT_FAILURE`) |
| `--black ID` / `--white ID` | Agent id or display name (defaults to `alphabeta` vs. `alphazero`, or first two configured agents) |
| `--swap-sides` | Alternate Black and White each game |
| `--timeout-ms MS` | Per-move response timeout in milliseconds (default `120000`) |
| `--log-out PATH` | Write one JSONL record per game (`game`, `black`, `white`, `result`, `winner`, `sgf`) |

`alphazero_adapter.py` accepts `--simulation-num=<N>`, `--checkpoint=<prefix-or-.pt>`, and `--preflight`, logging to `log/alphazero.log`.

## Stdio NDJSON Protocol

`ConsoleMaster` exchanges **UTF-8, newline-delimited JSON** on `stdin`/`stdout` (one JSON object per line). Flush `stdout` after every move (`flush=True` in Python) and write all logs to `stderr` or a file (`ConsoleProcess` drains `stderr` on a background thread).

**Request (`stdin`):**

```json
{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":"B[96];W[a5];B[a4];W[95]"}
```

- `command`: `"NEXT_BLACK"` or `"NEXT_WHITE"`; `rows` and `columns` are always `15`.
- `chessboard` is **not standard SGF** (despite the internal helper name `GomokuFormatter.toSGF`): empty board is `""`; non-empty history is `;`-separated `P[rc]` tokens (`B`/`W`, alternating from `B`), where `r` (row) and `c` (column) are single **0-indexed hex digits** `0`-`9`, `a`-`e` (`0`..`14`), **row first, then column**.

**Response (`stdout`):**

```json
{"rowIndex":7,"columnIndex":7}
```

Both fields must be exact JSON integers in `0..14` pointing to an unoccupied cell.

**Lifecycle and rules:**
- Commands run via `sh -c "exec <command>"` (Unix) or `cmd.exe /c <command>` (Windows), stay alive across turns of one game, and restart on new games.
- `ConsoleMaster` caches processes by exact command string: in mirror matches, one process receives both `NEXT_BLACK` and `NEXT_WHITE`, so always inspect `command` and `chessboard` on every turn.
- Default per-move timeout is `2` minutes (`2` s graceful + `2` s forcible shutdown). Invalid JSON, illegal moves, timeouts, or crashes fail the game as `AGENT_FAILURE` (counted as a forfeit loss in `--games` mode).
- Rules are 15×15 freestyle Gomoku: Black moves first, 5 or more consecutive stones in any direction wins (overlines win; no Renju forbidden moves or Swap2), and 225 occupied cells with no line is a draw.

## Modules and Reference Agents

| Path | Description |
| --- | --- |
| `gomoku-battle-core` | 15×15 board model, freestyle referee (`GameReferee`), pattern utilities, hex formatter (`GomokuFormatter`), no JavaFX |
| `gomoku-battle-console` | Match runner (`ConsoleMaster`), headless tournament CLI (`ConsoleBootstrap`), Elo scoreboard, stdio wrapper (`ConsoleProcess`), no JavaFX |
| `gomoku-battle-dashboard` | JavaFX 25 desktop UI with independent per-side player selectors |
| `gomoku-battle-alphabetasearch` | Built-in Java Alpha-Beta agent (depth 7, top 10 candidates within distance 2), no JavaFX |
| `gomoku-battle-alphazero` | Python adapter (`alphazero_adapter.py`) bridging [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) |
| `examples/` | Python 3 stdlib bots: [`random_bot.py`](examples/random_bot.py) (~33 lines), [`greedy_bot.py`](examples/greedy_bot.py), [`llm_bot.py`](examples/llm_bot.py) (OpenAI-compatible BYOK) |
| `scripts/verify_agent.py` | Protocol compliance verifier for any external bot command |
| `web/` | Dependency-free static browser replay viewer for custom hex logs and JSONL tournament records (`node web/build.mjs` builds `dist/`; manual deploy via [`.github/workflows/pages.yml`](.github/workflows/pages.yml), not currently hosted) |

## Tests

```bash
./mvnw --batch-mode test                 # Java unit tests across all modules
./build.sh                               # Build, test, and package runnable JARs into bin/
pytest --ignore=alphazero-board-games    # Python adapter tests (requires initialized submodule)
node web/build.mjs && node --test web/tests/replay.test.mjs web/tests/seo.test.mjs   # Replay viewer unit tests
```

## Limitations

- **Freestyle 15×15 only:** No Renju forbidden moves, Standard exact-5, Caro, Swap2, or variable board sizes.
- **Custom NDJSON protocol:** Existing Gomocup binaries need an adapter rather than plugging in directly.
- **Two-agent tournament CLI:** `--black` and `--white` run head-to-head series (with `--swap-sides`); multi-agent round-robin and Swiss scheduling are not built in yet.

## Related and License

- **AlphaZero engine:** [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games)
- **Write-up:** [I Built an AI Arena and Trained AlphaZero to Play Gomoku](https://dev.to/zhixiangli/i-built-an-ai-arena-and-trained-alphazero-to-play-gomoku-heres-how-588m) (DEV Community)
- [Contributing](CONTRIBUTING.md) · [Apache-2.0 License](LICENSE) · [More projects by @zhixiangli](https://github.com/zhixiangli)
