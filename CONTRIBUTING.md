# Contributing

Contributions are welcome. Keep pull requests small, focused on one change, and easy to review.

## Local Setup

- **Java modules:** Java 25 (pinned in `.java-version`), the bundled Maven Wrapper (`./mvnw`, using Apache Maven 3.9.16; falls back to `mvn` on `PATH` when `./mvnw` is not executable), and a POSIX shell (`sh` / `bash`).
- **AlphaZero adapter (optional):** Python 3.12+, [`uv`](https://docs.astral.sh/uv/), and the initialized `alphazero-board-games` submodule (`git submodule update --init --recursive`).

## Checks Before Opening a PR

Run the same checks executed in `.github/workflows/ci.yml`:

```bash
test -x ./mvnw
./build.sh
test "$(git ls-files -s mvnw | cut -c 1-6)" = "100755"
test "$(git ls-files -s build.sh | cut -c 1-6)" = "100755"
test "$(git ls-files -s battle.sh | cut -c 1-6)" = "100755"
sh -n mvnw
bash -n build.sh battle.sh
for artifact in dashboard console alphabetasearch; do
  test -f "bin/gomoku-battle-${artifact}-"*-jar-with-dependencies.jar
done
./battle.sh -h
if ./battle.sh -c target/missing-player.properties; then exit 1; fi
```

For Java unit tests alone (without repackaging fat JARs), run `./mvnw --batch-mode test`. Ensure `mvnw`, `build.sh`, and `battle.sh` remain executable (`100755` in git).

When modifying `gomoku-battle-alphazero/` (with the submodule initialized and Python dependencies installed):

```bash
python -m pytest --ignore=alphazero-board-games
```

## Adding an Example Agent

1. Implement a standalone script under `examples/` that speaks the UTF-8 stdio NDJSON protocol documented in [README.md](README.md#ai-agent-protocol-stdio-ndjson) (see [`examples/random_bot.py`](examples/random_bot.py)).
2. Decode the custom 0-indexed hex `chessboard` (`0`–`9`, `a`–`e`, row first, then column; `""` for an empty board).
3. Flush `stdout` after every response line, write logs only to `stderr` or a file, and read `command` on every turn so mirror matches work when `ConsoleMaster` shares one process per command string.
4. Test against both an empty board and a populated board over a persistent `stdin` pipe without closing `stdin` between moves.

## Guidelines

- Target the `master` branch with focused PRs (separate bug fixes, build/CI updates, and documentation changes).
- Add or update unit tests for behavior changes and bug fixes.
- Do not commit built JARs (`bin/`, `target/`), runtime logs (`log/`), or unnecessary binary artifacts.
