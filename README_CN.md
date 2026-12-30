# AgentMesh — Obsidian 本地多智能体编排指挥舱

> [English](./README.md) | **简体中文** | [🌐 在线产品展示页](https://alanwpy.github.io/obsidian-agent-mesh/)

[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1.svg)](./LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-v1.5%2B-7c3aed.svg)](https://obsidian.md)
[![Mobile Compatible](https://img.shields.io/badge/isDesktopOnly-false-10b981.svg)](#移动端只读与队列模式)
[![Zero Dependencies](https://img.shields.io/badge/Bridge-纯%20Python%203.9%2B%20标准库-06b6d4.svg)](#手动安装与命令行参考)
[![Local-First](https://img.shields.io/badge/Architecture-100%25%20本地优先-f59e0b.svg)](#隐私与本地优先设计)

将你的 **Obsidian 知识库（Vault）** 升级为**本地优先的多智能体任务控制中心**：一键自动发现本机已安装的 AI 编程智能体（**Claude Code**、**Codex CLI**、**Gemini CLI / Antigravity**、**Aider**、**OpenCode**、**Cursor CLI**、**Qwen Code**），实现 **主控（Lead）→ 协作者（Collaborator）→ 独立复核（Reviewer）** 的跨会话协同、实时任务下钻检视，以及 GitHub 风格的每日 Token 消耗热力图日历。

<p align="center">
  <img src="./docs/demo/agentmesh-demo.gif" alt="Obsidian AgentMesh 10秒动态界面演示" width="900" />
</p>

> 🎬 **高清配音演示视频（1080p 带字幕）：** [中文 1080p 演示视频 (MP4)](https://github.com/AlanWPY/obsidian-agent-mesh/releases/latest/download/AgentMesh_Demo_ZH_1080p.mp4) · [English 1080p Video](https://github.com/AlanWPY/obsidian-agent-mesh/releases/latest/download/AgentMesh_Demo_EN_1080p.mp4)

---

## 界面预览

### 1. 任务控制中心（Mission Control Cockpit）
实时任务卡片展示由子任务完成度与同行评审结果**动态计算的进度条**、Lead → Collaborator 协同流水线徽章、**一键主动编排（`Auto-Orchestrate`）**、交互式 **`+ New Mission` / 单兵与首席协作编排抽屉**（支持绑定指定历史会话与 `--readonly` 只读审计沙箱）以及全局 KPI 遥测。

![任务控制中心](./docs/screenshots/01_mission_control_dashboard.png)

### 2. 可点击任务下钻检视器（Mission Drill-Down Inspector）
点击任意任务卡片展开交互式详情抽屉，直观查看每位在岗智能体的**当前具体任务、目标、绑定会话 ID、实时运行时长、Token 消耗与最新输出摘录**，并支持一键**主动委派协作者（Proactively Delegate）**、**读取最新输出（Read Latest Output）**或**打开评审笔记**。

![任务下钻检视器](./docs/screenshots/02_mission_drilldown_inspector.png)

### 3. GitHub 风格每日 Token 热力图日历
按全部智能体或单个智能体筛选查看近 26 周每日 Token 强度热力图及近 14 天速率柱状图；支持指挥舱标签页、```` ```agent-mesh-calendar``` ```` 笔记嵌入，并可**自动联动为 Obsidian `calendar-beta` 侧边栏月历按每日 Token 消耗量着深浅绿色热力**。

![Token 热力图日历](./docs/screenshots/03_token_heatmap_calendar.png)

### 4. 自动发现本地智能体舰队与实时会话控制台
点击**扫描并配置本地智能体（Scan & Configure Local Agents）**即可自动探测本机运行时、无损安装通用协作 Skill（自动备份并支持回滚），并在跨智能体实时控制台中直接向指定会话派发任务与回读输出。

![自动发现与实时控制台](./docs/screenshots/04_auto_discovery_and_live_console.png)

---

## 一句话零门槛自动安装（单智能体自举）

只需克隆本仓库，然后将下面**这一句话**发送给你本机的任意 AI 编程智能体（Claude Code / Codex / Gemini CLI / Aider / Cursor）：

```text
请阅读 AGENT_BOOTSTRAP.md，并为我的 Obsidian Vault（路径："/path/to/your/ObsidianVault"）完成 AgentMesh 自动安装与环境配置。
```

该智能体将严格按 [`AGENT_BOOTSTRAP.md`](./AGENT_BOOTSTRAP.md) 自动完成：
1. 跨平台（Windows / macOS / Linux）自动扫描本机已安装的同伴 AI 智能体。
2. 将 `skills/agent-mesh-orchestrator/SKILL.md` 无损安装到每个检测到的智能体技能目录中（覆盖前自动生成 `.bak` 备份，支持 `--rollback` 一键回滚）。
3. 复制编译好的 Obsidian 插件文件，并原子化写入 `.obsidian/community-plugins.json` 完成注册。
4. 初始化 `AgentMesh/` 目录（`00_Mesh_Home.md`、`TASKS.md`、`BLACKBOARD.md`、`HANDOFFS/`、`REVIEWS/`）与 `.agentmesh/telemetry.json`。
5. 执行一步跨智能体发现与握手自检。

---

## 系统架构

```mermaid
flowchart LR
    subgraph Vault["Obsidian Vault（可读 Markdown + 离线 JSON）"]
        Home["AgentMesh/00_Mesh_Home.md\n(agent-mesh-board & calendar)"]
        Tasks["AgentMesh/TASKS.md\n与 BLACKBOARD.md"]
        Reviews["AgentMesh/HANDOFFS/\n与 REVIEWS/"]
        Telemetry[".agentmesh/telemetry.json\n与 command_queue.json"]
    end

    subgraph Plugin["Obsidian 插件（桌面端 + 移动端）"]
        Cockpit["任务控制中心\n与下钻检视器"]
        Heatmap["每日 Token 热力图"]
        Console["跨智能体实时控制台"]
    end

    subgraph Bridge["零依赖 Python 本地桥接层"]
        Boot["bootstrap_agent_mesh.py\n（自动发现、安装与回滚）"]
        Ctrl["agent_mesh_bridge.py\n（双向会话控制与遥测采集）"]
    end

    subgraph Agents["本地 AI 智能体舰队"]
        Claude["Claude Code\n(claude -r ... --output-format json)"]
        Codex["Codex CLI\n(exec resume / 活跃写入自动回退 queue)"]
        Gemini["Gemini CLI / Antigravity\n(agentapi / gemini --resume)"]
        Aider["Aider / OpenCode / 自定义 CLI"]
    end

    Plugin <--> Telemetry
    Plugin --> Home
    Cockpit -->|"桌面端直连 / 移动端入队"| Bridge
    Ctrl <-->|"JSONL 会话日志 + CLI 派发"| Agents
    Agents <-->|"读写共享任务图"| Tasks
    Agents <-->|"独立同行评审"| Reviews
    Boot -->|"自动安装 SKILL.md"| Agents
```

---

## 框架对比（为什么选择 AgentMesh）

| 能力维度 | **Obsidian AgentMesh** | LangGraph | CrewAI | AutoGen |
|---|---|---|---|---|
| **主交互界面** | 原生 Obsidian 指挥舱 + Markdown 知识库 | Python 图编排 SDK | Python 角色编排 SDK | Python 对话编排 SDK |
| **直接编排本机已有 CLI 智能体**（Claude Code / Codex / Gemini / Aider） | **原生支持（可续接既有会话）** | 需自行封装 | 需自行封装 | 需自行封装 |
| **人机协同共享黑板** | 原生双向链接、Markdown 评审与图谱 | 外部 Studio | 命令行 / 企业界面 | 终端 / Studio |
| **零云端依赖 / 零第三方包** | **100% 本地优先（纯 Python 标准库 + Node）** | 需安装依赖栈 | 需安装依赖栈 | 需安装依赖栈 |
| **活跃写入会话防冲突保护** | **自动检测 rollout 写入并降级 `codex queue --thread`** | 无 | 无 | 无 |
| **移动端支持 (`isDesktopOnly: false`)** | **iOS / Android 离线浏览 + 命令队列同步** | 不支持 | 不支持 | 不支持 |
| **每日 Token 热力图与舰队遥测** | **内置 26 周 GitHub 风格热力图** | 依赖云端平台 | 外部追踪 | 外部日志 |

---

## 支持的本地智能体矩阵

| 智能体 | 自动发现路径 | Skill 安装位置 | 会话续接与派发策略 | 本地日志遥测 |
|---|---|---|---|---|
| **Claude Code** | `claude` + `~/.claude` | `~/.claude/skills/agent-mesh-orchestrator/` | `claude -r <id> -p "<msg>" --output-format json` | `~/.claude/projects/**/*.jsonl` |
| **Codex CLI** | `codex` + `~/.codex` | `~/.codex/skills/agent-mesh-orchestrator/` | `codex exec resume <id>`（活跃写入时自动降级 `codex queue --thread`） | `~/.codex/sessions/**/*.jsonl` |
| **Gemini CLI / Antigravity** | `gemini` / `agentapi` + `~/.gemini` | `~/.gemini/skills/agent-mesh-orchestrator/` | `agentapi send-message` 或 `gemini --resume <id> -p` | `~/.gemini/sessions/**/*.jsonl` |
| **Aider** | `aider` + `~/.aider` | `~/.aider/skills/agent-mesh-orchestrator/` | `aider --message "<msg>" --yes-always` | `~/.aider/sessions/**/*.jsonl` |
| **OpenCode** | `opencode` + `~/.opencode` | `~/.opencode/skills/agent-mesh-orchestrator/` | `opencode run --session <id>` | `~/.opencode/sessions/**/*.jsonl` |
| **Cursor CLI** | `cursor-agent` / `cursor` + `~/.cursor` | `~/.cursor/skills/agent-mesh-orchestrator/` | 通用 CLI 适配器 | 工作区索引 |
| **Qwen Code** | `qwen` + `~/.qwen` | `~/.qwen/skills/agent-mesh-orchestrator/` | 通用 CLI 适配器 | 工作区索引 |

---

## 手动安装与命令行参考

### 1. 零依赖构建插件

需 Node.js `>=22.18`（无需 `npm install`，直接使用内置 TypeScript 剥离器编译并通过离线与移动端静态审计）：

```bash
node build.mjs
```

### 2. 自动发现与 Vault 初始化

```bash
# 1) 仅预览扫描结果，不写入任何文件
python bridge/bootstrap_agent_mesh.py --vault "/path/to/your/vault" --dry-run

# 2) 无损安装 Skill、复制插件、原子注册并初始化 Vault 脚手架
python bridge/bootstrap_agent_mesh.py --vault "/path/to/your/vault" --apply

# 3) 随时一键回滚到安装前状态
python bridge/bootstrap_agent_mesh.py --vault "/path/to/your/vault" --rollback
```

### 3. 跨智能体双向会话控制桥接命令

```bash
# 发现本机已安装智能体与可续接会话数
python bridge/agent_mesh_bridge.py discover --json

# 按 UUID、工作目录（CWD）或标题定位会话
python bridge/agent_mesh_bridge.py locate-session --cwd "platform-auth" --json

# 向既有会话派发指令（支持 --dry-run 演练）
python bridge/agent_mesh_bridge.py send --agent codex --session "<SESSION_ID>" --message "运行单元测试" --json

# 回读目标会话最新助手输出
python bridge/agent_mesh_bridge.py read-output --agent claude --session "<SESSION_ID>" --limit 3 --json

# 主动编排检查：发现待办或未审计子任务并生成/派发协作者委派
python bridge/agent_mesh_bridge.py orchestrate --vault "/path/to/your/vault" --json

# 采集本地日志刷新 `.agentmesh/telemetry.json`
python bridge/agent_mesh_bridge.py collect-telemetry --vault "/path/to/your/vault" --json
```

---

## 移动端只读与队列模式

插件 `manifest.json` 严格保持 `"isDesktopOnly": false`，且 `build.mjs` 内置静态审计禁止顶层静态 `require("child_process")` 与外部 CDN：
- **桌面端**：点击按钮直接调用本地 Python 桥接脚本实时执行。
- **移动端（iOS / Android）**：完整离线渲染任务看板、检视器与 Token 热力图，所有派发操作自动写入 `.agentmesh/command_queue.json`，待 Vault 同步回桌面端后执行。

---

## 隐私与本地优先设计

- **零外部 CDN / 零遥测上报**：所有前端代码、样式与数据均 100% 运行在本地 Obsidian 中。
- **零 pip 外部依赖**：`bootstrap_agent_mesh.py` 与 `agent_mesh_bridge.py` 仅使用 Python 3.9+ 标准库。
- **原子写入与完整回滚**：所有配置和 Skill 写入均采用临时文件原子替换（`os.replace`）并记录回滚清单。

---

## 运行自动化测试

```bash
# 运行 Obsidian 插件逻辑与模拟运行时单元测试
node --test tests/agent-mesh.test.mjs

# 运行 Python 自动发现、回滚与双向会话桥接单元测试
python -m unittest discover -s tests -p "test_*.py" -v
```

---

## 开源协议

[MIT](./LICENSE) © AgentMesh Contributors
