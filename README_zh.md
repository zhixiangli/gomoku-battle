# Gomoku Battle

[![CI](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-green.svg)](LICENSE)
[![Java 25](https://img.shields.io/badge/Java-25-orange.svg)](https://adoptium.net/)
[![JavaFX 25 LTS](https://img.shields.io/badge/JavaFX-25%20LTS-blue.svg)](https://openjfx.io/)

[English](README.md) | 中文

Gomoku Battle 是一个基于 Apache-2.0 协议的 Java / Python 五子棋 AI 对战平台，通过基于标准输入输出（stdio）的按行 JSON（NDJSON）协议，支持人类玩家、内置 Alpha-Beta Search、AlphaZero 以及任意语言编写的自定义智能体同台对弈。

<p align="center"><img src="assets/black-alphabetasearch-vs-white-alphazero.svg" alt="Black (Alpha-Beta Search) vs White (AlphaZero) replay" width="460" /></p>

## 快速开始

`./build.sh` 会调用仓库内置的 Maven Wrapper（`./mvnw --batch-mode clean package`；若 `./mvnw` 不可执行则回退到 `PATH` 中的 `mvn`），运行测试并将可执行的 `dashboard`、`console`、`alphabetasearch` fat JAR 复制到 `bin/`。

> **关于 `battle.properties` 的说明：** `PlayerProperties` 目前在启动时要求 `agent.alphabeta.cmd` 与 `agent.alphazero.cmd` **两者均不能为空**。子进程采用延迟启动，仅在对应执棋方首次需要落子时才会创建。

### 方案 A — 仅使用 Java（人机对弈 Alpha-Beta）

环境要求：
- Java **25**（版本固定在 `.java-version` 中）
- Maven Wrapper（内置可执行 `./mvnw`，自动使用 Apache Maven 3.9.16；若不可执行则回退到 `PATH` 中的 `mvn` 3.9+）
- POSIX Shell（`sh` / `bash`）
- Python **3.9+**（若使用下方内置的 `examples/random_bot.py` 作为占位命令）

1. 克隆并构建（无需初始化 AlphaZero 子模块）：

```bash
git clone https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
```

2. 创建本地配置文件，将 `agent.alphazero.cmd` 指向轻量占位命令（例如 [`examples/random_bot.py`](examples/random_bot.py)，无需 PyTorch 或子模块）：

```bash
cat <<'EOF' > battle-local.properties
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar
agent.alphazero.cmd=python3 examples/random_bot.py
EOF
```

3. 启动 JavaFX 界面（跳过 `-p`，该参数仅用于检查 AlphaZero 适配器）：

```bash
./battle.sh -c battle-local.properties
```

界面启动后，黑方默认为 **Alpha-Beta Search**，白方默认为 **AlphaZero**。在下拉菜单中将双方分别切换为 **Human** 与 **Alpha-Beta Search**，点击棋盘即可开始对弈。也可以直接通过命令行验证占位机器人：

```bash
printf '{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":"B[96];W[a5];B[a4];W[95]"}\n' | python3 examples/random_bot.py
```

输出示例（实际坐标会在 `0..14` 的空位中随机选择）：

```json
{"rowIndex":7,"columnIndex":7}
```

### 方案 B — 启用 AlphaZero

除 Java 25 与 POSIX Shell 外，还需：
- Python **3.12+** 与 [`uv`](https://docs.astral.sh/uv/)
- [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) 子模块
- 匹配 `GomokuConfig.save_checkpoint_path` 的 `.pt` 权重文件（子模块已自带 `gomoku_15_15/data/model*.pt`）

1. 带子模块克隆、构建、预检并启动：

```bash
git clone --recurse-submodules https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
./battle.sh -p -c battle.properties
./battle.sh -c battle.properties
```

若此前未使用 `--recurse-submodules` 克隆，请先执行：

```bash
git submodule update --init --recursive
```

`./battle.sh -p -c battle.properties` 会在不启动对局的前提下执行 `agent.alphazero.cmd --preflight`，检查 `gomoku_15_15/config.py` 与对应的 `*.pt` 权重是否存在。通过时输出类似如下：

```text
AlphaZero preflight passed: <repo-path>/alphazero-board-games/./gomoku_15_15/data/model*.pt
Battle preflight passed
```

2. 无界面（headless）模式运行：

```bash
./battle.sh -d -c battle.properties
```

无界面模式会直接启动 `ConsoleBootstrap`，由黑方（`agent.alphabeta.cmd`）对阵白方（`agent.alphazero.cmd`），每次分出胜负或和棋后自动开新局，按 `Ctrl+C` 停止。

### 启动脚本参数与配置

`./battle.sh` 支持的参数：
- `-c VALUE`：指定玩家配置文件路径（必填）
- `-d`：无界面运行 `gomoku-battle-console`
- `-p`：校验 AlphaZero 环境配置后退出
- `-h`：显示帮助信息

默认 [`battle.properties`](battle.properties)：

```properties
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar
agent.alphazero.cmd=uv run --project alphazero-board-games python gomoku-battle-alphazero/alphazero_adapter.py --simulation-num=5000
```

- `agent.alphabeta.cmd`：选择 **Alpha-Beta Search** 时执行的启动命令。
- `agent.alphazero.cmd`：选择 **AlphaZero** 时执行的启动命令（可通过 `--simulation-num=<N>` 调整每步 MCTS 模拟次数，默认 `5000`）。适配器日志写入 `log/alphazero.log`（每次运行覆盖）。
- 在图形界面中，黑方和白方可独立选择 **Human**、**Alpha-Beta Search** 或 **AlphaZero**；切换任一方会立即重新开始一局。

## 项目模块

| 模块 | 说明 |
|---|---|
| `gomoku-battle-core` | 15×15 棋盘模型、无禁手胜负/和棋裁判（`GameReferee`）、棋型工具与十六进制着法格式化器（`GomokuFormatter`） |
| `gomoku-battle-console` | 对局协调器（`ConsoleMaster`）、无界面入口（`ConsoleBootstrap`）、stdio 进程管理（`ConsoleProcess`）与 NDJSON 协议解析 |
| `gomoku-battle-dashboard` | JavaFX 桌面界面，支持实时展示棋局与切换双方玩家 |
| `gomoku-battle-alphabetasearch` | 内置 Java Alpha-Beta Search 基准智能体（`AlphaBetaSearchAgent`，搜索深度 7，取距已有棋子距离 2 以内的前 10 个候选点） |
| `gomoku-battle-alphazero` | Python 适配器（`alphazero_adapter.py`），将 [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games)（MCTS + 神经网络）接入 stdio JSON 协议 |
| `examples` | 最小示例智能体（[`examples/random_bot.py`](examples/random_bot.py)），仅依赖 Python 3 标准库 |

## AI 智能体协议（stdio NDJSON）

`ConsoleMaster` 通过 **UTF-8 按行分隔的 JSON（NDJSON）** 与外部智能体在 `stdin` / `stdout` 上通信，每行一个 JSON 对象。

- **每次输出响应后必须刷新 `stdout`**（例如 Python 中使用 `print(..., flush=True)`），否则平台会一直阻塞等待换行符。
- **`stdout` 仅用于输出 JSON 落子响应。** 调试与日志请输出到 `stderr` 或文件；`ConsoleProcess` 会在后台守护线程中持续读取 `stderr`，避免子进程因管道写满而阻塞。

### 请求格式

| 字段 | 类型 | 说明 |
|---|---|---|
| `command` | string | `"NEXT_BLACK"` 或 `"NEXT_WHITE"` |
| `rows` | integer | 棋盘行数，固定为 `15` |
| `columns` | integer | 棋盘列数，固定为 `15` |
| `chessboard` | string | 按落子顺序排列的完整历史，采用**自定义 0 起始十六进制**格式（非标准 SGF） |

**棋盘编码（`chessboard`）——非标准 SGF：**
- 空棋盘（开局第一手）：`""`。
- 非空棋盘：以 `;` 分隔的 5 字符标记 `P[rc]`，不含括号，也没有首尾分号。
- `P` 为 `B`（黑）或 `W`（白），始终由 `B` 先手并严格交替（`B`、`W`、`B`、`W`...）。
- `r`（行）与 `c`（列）均为单个 **0 起始十六进制字符** `0`–`9`、`a`–`e`（`0` = 0，...，`9` = 9，`a` = 10，`b` = 11，`c` = 12，`d` = 13，`e` = 14），且顺序为**先行后列**。
- 尽管内部方法名为 `GomokuFormatter.toSGF`，请勿将该字符串交给标准 SGF 解析器（标准 SGF 使用带 `(;...)` 包裹、先列后行的 `a`–`o` 坐标）。

开局请求示例：

```json
{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":""}
```

中局请求示例（黑 `(9, 6)`、白 `(10, 5)`、黑 `(10, 4)`、白 `(9, 5)`）：

```json
{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":"B[96];W[a5];B[a4];W[95]"}
```

### 响应格式

| 字段 | 类型 | 说明 |
|---|---|---|
| `rowIndex` | integer | `0..14` 范围内的精确整数行号（JSON 数字，不可加引号） |
| `columnIndex` | integer | `0..14` 范围内的精确整数列号（JSON 数字，不可加引号） |

返回的坐标必须为空位。响应示例：

```json
{"rowIndex":7,"columnIndex":7}
```

### 子进程生命周期与超时

- **启动方式：** `ConsoleProcess` 通过 `sh -c "exec <command>"` 启动智能体命令。
- **延迟启动、单局常驻：** 子进程在其执棋方首次需要落子时启动，并在当前对局内持续存活，复用同一进程处理后续回合。
- **按命令字符串复用：** `ConsoleMaster` 以完整命令字符串为键缓存进程。若黑白双方配置了相同命令（镜像对弈），同一个进程会同时收到 `NEXT_BLACK` 与 `NEXT_WHITE` 请求，因此每回合都应根据 `command` 和 `chessboard` 决策，而不要缓存固定执棋颜色。
- **新局重启：** 开始新对局时，平台会先关闭所有运行中的智能体子进程，随后按需重新拉起。
- **超时设置：**
  - **单步响应超时：** `2` 分钟（`DEFAULT_RESPONSE_TIMEOUT`），超时后关闭进程并判定对局失败。
  - **关闭超时：** `2` 秒（`CLOSE_TIMEOUT`），先调用 `Process.destroy()` 等待最多 2 秒，若仍未退出则调用 `Process.destroyForcibly()` 并最多再等 2 秒。
- **异常处理：** 非法 JSON、非整数或越界坐标、落在已有棋子位置、超时或进程意外退出都会使对局进入 `AGENT_FAILURE` 状态。

### 棋局规则

- **棋盘尺寸：** 固定 15×15（`GomokuConst.CHESSBOARD_SIZE = 15`），黑先白后。
- **胜负判定（无禁手 `>= 5`）：** `GameReferee.isWin` 判定横、竖、斜任意方向连续 `>= 5` 子即获胜（`GomokuConst.CONSECUTIVE_NUM = 5`）。长连（6 子及以上）算胜，不包含 Renju 禁手（三三、四四）或 Swap2 开局规则。
- **和棋：** 全部 225 个交叉点占满且无一方连成五子。

### 参考智能体

| 智能体 | 语言 | 入口文件 | 说明 |
|---|---|---|---|
| Random Bot | Python 3.9+（标准库） | [`examples/random_bot.py`](examples/random_bot.py) | 约 33 行的入门示例，解析 `B[rc];W[rc]` 并随机选择空位 |
| Alpha-Beta Search | Java | [`AlphaBetaSearchAgent.java`](gomoku-battle-alphabetasearch/src/main/java/com/zhixiangli/gomoku/alphabetasearch/AlphaBetaSearchAgent.java) | 继承 `ConsoleAgent` 的内置基准智能体 |
| AlphaZero | Python 3 | [`alphazero_adapter.py`](gomoku-battle-alphazero/alphazero_adapter.py) | [alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) 适配器（支持 `--simulation-num`、`--preflight`） |

如需接入自定义机器人，可在 `battle.properties` 中替换任一启动命令（例如 `agent.alphazero.cmd=python3 examples/random_bot.py`），并在界面下拉菜单中选择对应槽位。

## 运行测试

Java 单元测试（使用内置 Maven Wrapper 通过 Maven Surefire 运行各模块测试）：

```bash
./mvnw --batch-mode test
```

如需编译、运行测试并将可执行 fat JAR 打包复制到 `bin/`（与 CI 一致）：

```bash
./build.sh
```

Python 适配器测试（需先初始化 `alphazero-board-games` 子模块并安装 Python 依赖；`--ignore` 用于跳过子模块自身的测试套件）：

```bash
pytest --ignore=alphazero-board-games
```

GitHub Actions CI（`.github/workflows/ci.yml`）会在每次 Pull Request 以及推送到 `master` / `main` 时执行以下检查：校验 `./mvnw` 可执行并运行 `./build.sh`（测试、打包并验证 `bin/gomoku-battle-{dashboard,console,alphabetasearch}-*-jar-with-dependencies.jar`）、校验 `mvnw`、`build.sh` 和 `battle.sh` 的 `100755` 可执行权限、执行语法检查（`sh -n mvnw` 与 `bash -n build.sh battle.sh`）、运行 `./battle.sh` 冒烟测试（`-h` 与缺失配置报错），以及运行 `python -m pytest --ignore=alphazero-board-games`。

## 与同类项目对比

| 项目 | 协议 | 语言 / 运行时 | 定位 | 通信协议与规则 | 维护状态（2026-12 核对） |
|---|---|---|---|---|---|
| `gomoku-battle`（本仓库） | Apache-2.0 | Java 25 + JavaFX 25（AlphaZero 可选 Python 3.12 + PyTorch + `uv`） | 跨语言对战平台（JavaFX 界面 + 无界面控制台），内置 Alpha-Beta 与 AlphaZero 适配器 | stdio NDJSON + 自定义 0 起始十六进制棋局；15×15 无禁手（`>= 5`） | 活跃（暂未发布版本 tag） |
| [Piskvork](https://github.com/plastovicka/Piskvork) / [Gomocup](https://gomocup.org/) | GNU GPL（见 `piskvork.txt`，未注明版本号） | C++（Windows 桌面端） | Gomocup 引擎的标准五子棋/连珠界面与锦标赛管理工具 | Gomocup 文本协议（`START`、`BEGIN`、`TURN`、`BOARD`、`INFO`）；支持无禁手、Renju、Caro、计时、悔棋、皮肤 | 最近提交 2025-06-19 |
| [junxiaosong/AlphaZero_Gomoku](https://github.com/junxiaosong/AlphaZero_Gomoku) | MIT | Python（默认 Theano/Lasagne；可选 PyTorch、TF、Keras） | 独立 AlphaZero 教学与训练脚本 | 进程内 Python `Player` 接口；棋盘大小可配（附带 6×6 与 8×8 模型）；终端界面 | 最近提交 2024-04-24 |
| [dotb1ue/rapfi](https://github.com/dotb1ue/rapfi)（原 `dhbloo/rapfi`） | GPL-3.0 | C++（CPU） | 独立五子棋/连珠对弈与分析引擎（非对战界面） | Piskvork/Gomocup 协议及 Yixin 扩展；支持 Freestyle、Standard、Renju | Release `250615`（2025-06-15）；提交活跃 |

## 不适用场景 / 当前限制

- **固定双槽位配置：** `battle.properties` 目前要求同时填写 `agent.alphabeta.cmd` 与 `agent.alphazero.cmd`，暂不支持动态注册任意命名的智能体列表。
- **暂无锦标赛管理与 Elo 计算：** 无界面模式（`battle.sh -d`）会一直循环直到按 `Ctrl+C`（遇到 `AGENT_FAILURE` 会停止并等待退出），尚未支持 `--games` 局数限制、交换先后手、战绩导出或 Elo 评分。
- **仅支持 15×15 无禁手：** 棋盘固定为 15×15，规则为 `>= 5` 无禁手；如需 Renju 禁手、标准恰好五子、Caro、Swap2 或自定义棋盘尺寸，请使用 Piskvork 或 Rapfi。
- **不兼容 Gomocup 协议：** 智能体使用自定义 stdio NDJSON 协议，而非 Piskvork/Gomocup 协议；现有 Gomocup 引擎需额外编写适配层。
- **依赖 POSIX Shell：** `ConsoleProcess` 通过 `sh -c "exec ..."` 启动命令，且辅助脚本（`build.sh`、`battle.sh`）为 Bash；暂不支持原生 Windows。

## 常见问题（FAQ）

### 能否只用 Java 运行（不安装 PyTorch 或拉取 AlphaZero 子模块）？

可以。按上方方案 A 克隆并执行 `./build.sh`，将 `battle.properties` 复制一份并把 `agent.alphazero.cmd` 设为 `python3 examples/random_bot.py` 之类的轻量占位命令（因 `PlayerProperties` 要求两个键都非空），然后运行 `./battle.sh -c battle-local.properties` 并在界面中选择 **Human** 与 **Alpha-Beta Search**。

### 为什么我的标准 SGF 解析器无法解析 `chessboard` 字段？

因为它采用的是自定义格式而非标准 SGF。尽管内部方法名为 `GomokuFormatter.toSGF`，但 `chessboard` 是用 `;` 分隔的 `P[rc]` 字符串，坐标使用 0 起始十六进制 `0`–`9`、`a`–`e`，顺序为**先行后列**（空棋盘为 `""`），与标准 SGF 的 `(;B[aa]...)` 不同。

### 如何接入其他语言编写的自定义机器人？

编写一个可执行程序：每回合从 `stdin` 读取一行 JSON，向 `stdout` 打印 `{"rowIndex":r,"columnIndex":c}\n` 并立即 flush。在 `battle.properties` 中把 `agent.alphabeta.cmd` 或 `agent.alphazero.cmd` 改为你的启动命令，在界面中选中对应槽位即可。最小 Python 示例见 [`examples/random_bot.py`](examples/random_bot.py)。

### 为什么我的机器人在输出第一步后卡住了？

常见原因有两点：（1）每次输出 JSON 后未刷新 `stdout`（管道模式下默认块缓冲，Python 请加 `flush=True`），导致 `ConsoleProcess` 的 `BufferedReader.readLine()` 一直等待；（2）将日志输出到了 `stdout` 而非 `stderr` 或日志文件。

### 是否支持 Renju 禁手或长连判负？

不支持。`GameReferee.isWin` 采用无禁手规则（任意方向连续 `>= 5` 子即胜），6 子及以上长连同样判胜，且不限制三三、四四。

### 如何无界面运行对局或检查 AlphaZero 环境？

运行 `./battle.sh -p -c battle.properties` 可检查 `alphazero-board-games` 子模块与 `*.pt` 权重是否就绪；运行 `./battle.sh -d -c battle.properties` 可在无界面模式下运行两个配置智能体的对局。

## 相关链接

- **AlphaZero 引擎：** [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games)
- **技术文章（英文）：** [I Built an AI Arena and Trained AlphaZero to Play Gomoku — Here's How](https://dev.to/zhixiangli/i-built-an-ai-arena-and-trained-alphazero-to-play-gomoku-heres-how-588m)
- **参与贡献：** 详见 [CONTRIBUTING.md](CONTRIBUTING.md)
- **更多项目：** [github.com/zhixiangli](https://github.com/zhixiangli)

## 开源协议

基于 [Apache-2.0](LICENSE) 协议发布。
