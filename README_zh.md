# Gomoku Battle

[![CI](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml/badge.svg?branch=master)](https://github.com/zhixiangli/gomoku-battle/actions/workflows/ci.yml)
[![License: Apache-2.0](https://img.shields.io/badge/license-Apache--2.0-green.svg)](LICENSE)
[![Java 25](https://img.shields.io/badge/Java-25-orange.svg)](https://adoptium.net/)
[![JavaFX 25 LTS](https://img.shields.io/badge/JavaFX-25%20LTS-blue.svg)](https://openjfx.io/)

[English](README.md) | 中文

Gomoku Battle 是一个跨平台（Linux、macOS、Windows）、采用 Apache-2.0 协议的 15×15 无禁手五子棋（`>= 5`）AI 对战平台，同时提供 JavaFX 桌面界面与无界面 Elo 锦标赛 CLI。任意语言编写的机器人均可通过按行分隔的标准输入输出 JSON（NDJSON）接入（Python 入门机器人仅约 33 行），并内置 Java Alpha-Beta Search、[zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) 适配器、BYOK 大模型模板、协议校验脚本及静态浏览器棋局回放器。

<p align="center"><img src="assets/black-alphabetasearch-vs-white-alphazero.svg" alt="黑方 Alpha-Beta Search 对白方 AlphaZero（5,000 次模拟）50 手 VCF 获胜回放" width="460" /></p>
<p align="center"><em>实录 50 手对局：白方 AlphaZero（每步 5,000 次 MCTS 模拟）通过 5 步连续冲四（VCF）在 D4-D8 击败黑方 Alpha-Beta Search。</em></p>

## 与同类项目对比

| 项目 | 协议 | 平台与技术栈 | 定位 | 通信协议与规则 | 内置生态 |
| --- | --- | --- | --- | --- | --- |
| **`gomoku-battle`**（本仓库） | Apache-2.0 | Linux、macOS、Windows（Java 25 + JavaFX 25；AlphaZero 可选 Python 3.12 + `uv`） | 跨语言图形对战平台 + 无界面 Elo CLI + 浏览器回放器 | stdio NDJSON + 0 起始十六进制棋谱；15×15 无禁手（`>= 5`） | 内置 Alpha-Beta、AlphaZero 适配器（对接 #1 棋力 15×15 预训练权重）、Python 标准库入门/LLM 机器人、`verify_agent.py` |
| [Piskvork](https://github.com/plastovicka/Piskvork) / [Gomocup](https://gomocup.org/) | GNU GPL（`piskvork.txt` 未注明版本号） | Windows 桌面端（C++） | Gomocup 引擎的标准五子棋/连珠界面与锦标赛管理工具 | Gomocup 文本协议（`START`、`TURN`、`BOARD`、`INFO`）；无禁手、Renju、Caro、计时、悔棋 | 丰富的 Gomocup C++ 引擎生态（最近提交 2025-06-19） |
| [junxiaosong/AlphaZero_Gomoku](https://github.com/junxiaosong/AlphaZero_Gomoku) | MIT | Python（默认 Theano/Lasagne；可选 PyTorch/TF/Keras） | 独立 AlphaZero 教学与训练脚本 | 进程内 Python `Player` 接口；终端界面 | 附带 6×6 与 8×8 模型（最近提交 2024-04-24） |
| [dotb1ue/rapfi](https://github.com/dotb1ue/rapfi) | GPL-3.0 | 跨平台 CLI 引擎（C++） | 独立对弈与分析引擎（非图形对战平台） | Piskvork/Gomocup 协议及 Yixin 扩展；无禁手、标准五子、Renju | 竞赛级 C++ 搜索/NNUE 引擎（活跃；Release `250615`） |

如果你需要一个 Apache-2.0 许可、跨平台、同时带图形界面与无界面 Elo 评测的五子棋平台，并用极简 JSON 接入任意语言机器人，`gomoku-battle` 更合适；如果你需要 Renju 禁手、标准恰好五子、Caro、Swap2 或直接运行现成 Gomocup C++ 引擎，请选择 Piskvork 或 Rapfi。

## 快速开始

### 方案 A：仅使用 Java（人机对弈 Alpha-Beta）

需要 Java **25**（固定于 `.java-version`），内置 Maven Wrapper（`./mvnw` / `mvnw.cmd`，Apache Maven 3.9.16）自动完成构建。

```bash
git clone https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh                        # 运行测试并将可执行 fat JAR 复制到 bin/
./battle.sh -c battle.properties  # 启动 JavaFX 界面（默认黑方人类 vs 白方 Alpha-Beta）
```

Windows PowerShell：

```powershell
.\mvnw.cmd --batch-mode clean package
New-Item -ItemType Directory -Force -Path bin | Out-Null
Copy-Item -Force gomoku-battle-*\target\gomoku-battle-*-jar-with-dependencies.jar bin\
.\battle.ps1 -c battle.properties
```

无需构建 Java 即可直接校验任意机器人的协议合规性：

```bash
python3 scripts/verify_agent.py python3 examples/greedy_bot.py
```

### 方案 B：启用 AlphaZero 与无界面锦标赛

除 Java 25 外，还需 Python **3.12+**、[`uv`](https://docs.astral.sh/uv/) 及 [`alphazero-board-games`](https://github.com/zhixiangli/alphazero-board-games) 子模块（自带 15×15 预训练 `.pt` 权重）。

```bash
git clone --recurse-submodules https://github.com/zhixiangli/gomoku-battle.git
cd gomoku-battle
./build.sh
./battle.sh -p -c battle.properties   # 预检子模块与 .pt 权重
./battle.sh -c battle.properties      # 启动包含 AlphaZero 的图形界面
```

若此前未使用 `--recurse-submodules` 克隆，请先运行 `git submodule update --init --recursive`。

运行无界面多局评测并输出 Elo 积分榜（初始 `1500`、`K=32`，Markdown 表格输出到 `stdout`，每局 JSONL 写入 `--log-out`）：

```bash
./battle.sh -d -c battle.properties --games 10 --black alphabeta --white alphazero --swap-sides --timeout-ms 120000 --log-out log/match.jsonl
```

### 配置与命令行参数

在 [`battle.properties`](battle.properties) 中通过 `agent.<id>.cmd`（必填；`human` 为保留 id）和可选的 `agent.<id>.name` 注册任意数量的智能体。子进程仅在对应执棋方首次需要落子时延迟启动，因此 AlphaZero 为可选项。

```properties
agent.alphabeta.name=Alpha-Beta Search
agent.alphabeta.cmd=java -jar bin/gomoku-battle-alphabetasearch-0.0.1-SNAPSHOT-jar-with-dependencies.jar

agent.alphazero.name=AlphaZero
agent.alphazero.cmd=uv run --project alphazero-board-games python gomoku-battle-alphazero/alphazero_adapter.py --simulation-num=5000

# 可选 Python 标准库示例机器人：
# agent.random.name=Random Bot
# agent.random.cmd=python3 examples/random_bot.py
# agent.greedy.name=Greedy Bot
# agent.greedy.cmd=python3 examples/greedy_bot.py
```

`./battle.sh` / `.\battle.ps1` 常用参数：

| 参数 | 说明 |
| --- | --- |
| `-c PATH` | 玩家配置文件路径（必填） |
| `-d` | 无界面运行（`gomoku-battle-console`，无 JavaFX 依赖） |
| `-p` | 执行 AlphaZero `--preflight` 校验后退出 |
| `--games N` | 无界面对局数（传入其他锦标赛参数时默认 `1`；均未传则循环至 `Ctrl+C` 或 `AGENT_FAILURE`） |
| `--black ID` / `--white ID` | 黑/白方智能体 id 或显示名称（默认 `alphabeta` 对 `alphazero`，或前两个已配置智能体） |
| `--swap-sides` | 每局交替黑白先后手 |
| `--timeout-ms MS` | 单步响应超时毫秒数（默认 `120000`） |
| `--log-out PATH` | 逐局写入 JSONL 记录（`game`、`black`、`white`、`result`、`winner`、`sgf`） |

`alphazero_adapter.py` 支持 `--simulation-num=<N>`、`--checkpoint=<前缀或.pt>` 与 `--preflight`，日志写入 `log/alphazero.log`。

## Stdio NDJSON 协议

`ConsoleMaster` 通过 `stdin` / `stdout` 与外部智能体交换 **UTF-8 按行分隔的 JSON（NDJSON）**，每行一个对象。每次输出落子后必须立即刷新 `stdout`（Python 使用 `flush=True`），调试日志请写入 `stderr` 或文件（`ConsoleProcess` 在后台线程持续读取 `stderr`）。

**请求（`stdin`）：**

```json
{"command":"NEXT_BLACK","rows":15,"columns":15,"chessboard":"B[96];W[a5];B[a4];W[95]"}
```

- `command` 为 `"NEXT_BLACK"` 或 `"NEXT_WHITE"`；`rows` 与 `columns` 固定为 `15`。
- `chessboard` **不是标准 SGF**（尽管内部方法名为 `GomokuFormatter.toSGF`）：空棋盘为 `""`，非空历史为 `;` 分隔的 `P[rc]` 序列（`B`/`W` 从黑开始严格交替），`r`（行）与 `c`（列）为单个 **0 起始十六进制字符** `0`-`9`、`a`-`e`（`0`..`14`），**先行后列**。

**响应（`stdout`）：**

```json
{"rowIndex":7,"columnIndex":7}
```

两个字段必须为 `0..14` 的精确 JSON 整数且指向空位。

**生命周期与规则：**
- 命令在 Unix 通过 `sh -c "exec <command>"`、在 Windows 通过 `cmd.exe /c <command>` 启动；单局内常驻，新局自动重启。
- `ConsoleMaster` 按完整命令字符串复用进程：镜像对弈时同一进程会同时收到 `NEXT_BLACK` 与 `NEXT_WHITE`，每回合请根据 `command` 和 `chessboard` 决策。
- 默认单步超时 `2` 分钟（关闭时优雅等待 `2` 秒、强制等待 `2` 秒）。非法 JSON、违例落子、超时或进程退出都会记为 `AGENT_FAILURE`（`--games` 模式下判负）。
- 规则为 15×15 无禁手五子棋：黑先白后，任意方向连成 `>= 5` 子即胜（长连算胜，无 Renju 禁手或 Swap2），225 格占满未分胜负判和。

## 模块与参考智能体

| 路径 | 说明 |
| --- | --- |
| `gomoku-battle-core` | 15×15 棋盘、无禁手裁判（`GameReferee`）、棋型工具、十六进制格式化器（`GomokuFormatter`），无 JavaFX 依赖 |
| `gomoku-battle-console` | 对局协调（`ConsoleMaster`）、无界面锦标赛（`ConsoleBootstrap`）、Elo 积分榜、stdio 进程封装（`ConsoleProcess`），无 JavaFX 依赖 |
| `gomoku-battle-dashboard` | JavaFX 25 桌面界面，支持黑白双方独立选择玩家 |
| `gomoku-battle-alphabetasearch` | 内置 Java Alpha-Beta 基准智能体（深度 7，距离 2 内前 10 候选），无 JavaFX 依赖 |
| `gomoku-battle-alphazero` | Python 适配器（`alphazero_adapter.py`），接入 [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games) |
| `examples/` | 仅用 Python 3 标准库的示例：[`random_bot.py`](examples/random_bot.py)（约 33 行）、[`greedy_bot.py`](examples/greedy_bot.py)、[`llm_bot.py`](examples/llm_bot.py)（兼容 OpenAI API 的 BYOK 模板） |
| `scripts/verify_agent.py` | 外部机器人协议合规校验脚本 |
| `web/` | 零依赖静态浏览器棋局回放器，支持自定义十六进制棋谱与 JSONL 锦标赛日志（`node web/build.mjs` 构建 `dist/`；可通过 [`.github/workflows/pages.yml`](.github/workflows/pages.yml) 手动部署，当前未上线托管） |

## 测试

```bash
./mvnw --batch-mode test                 # 全部 Java 模块单元测试
./build.sh                               # 构建、测试并打包可执行 JAR 到 bin/
pytest --ignore=alphazero-board-games    # Python 适配器测试（需初始化子模块）
node web/build.mjs && node --test web/tests/replay.test.mjs web/tests/seo.test.mjs   # 浏览器回放器单元测试
```

## 当前限制

- **仅支持 15×15 无禁手：** 不含 Renju 禁手、标准恰好五子、Caro、Swap2 或自定义棋盘尺寸。
- **自定义 NDJSON 协议：** 现成 Gomocup 二进制引擎需额外编写适配层。
- **双方对战 CLI：** `--black` 与 `--white` 运行双方多局对战（支持 `--swap-sides`），暂未内置多人循环赛或瑞士轮调度。

## 相关链接与协议

- **AlphaZero 引擎：** [zhixiangli/alphazero-board-games](https://github.com/zhixiangli/alphazero-board-games)
- **技术文章（英文）：** [I Built an AI Arena and Trained AlphaZero to Play Gomoku](https://dev.to/zhixiangli/i-built-an-ai-arena-and-trained-alphazero-to-play-gomoku-heres-how-588m)
- [贡献指南](CONTRIBUTING.md) · [Apache-2.0 协议](LICENSE) · [作者更多项目 @zhixiangli](https://github.com/zhixiangli)
