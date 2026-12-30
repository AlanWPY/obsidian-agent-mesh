# AgentMesh — Multi-Agent Orchestrator for Obsidian

> **English** | [简体中文](./README_CN.md) | [🌐 Live Showcase Site](https://alanwpy.github.io/obsidian-agent-mesh/)

[![License: MIT](https://img.shields.io/badge/License-MIT-6366f1.svg)](./LICENSE)
[![Obsidian](https://img.shields.io/badge/Obsidian-v1.5%2B-7c3aed.svg)](https://obsidian.md)
[![Mobile Compatible](https://img.shields.io/badge/isDesktopOnly-false-10b981.svg)](#mobile-read--queue-mode)
[![Zero Dependencies](https://img.shields.io/badge/Bridge-Pure%20Python%203.9%2B%20stdlib-06b6d4.svg)](#local-session-bridge)
[![Local-First](https://img.shields.io/badge/Architecture-100%25%20Local--First-f59e0b.svg)](#privacy--local-first-design)

Turn your **Obsidian vault** into a **local-first Multi-Agent Mission Control Cockpit** that auto-discovers your installed AI coding agents (**Claude Code**, **Codex CLI**, **Gemini CLI / Antigravity**, **Aider**, **OpenCode**, **Cursor CLI**, **Qwen Code**), coordinates Lead -> Collaborator -> Independent Reviewer workflows, inspects live sessions in real time, and tracks daily token velocity with a GitHub-style heatmap calendar.

<p align="center">
  <img src="./docs/demo/agentmesh-demo.gif" alt="Obsidian AgentMesh 10-Second Animated Walkthrough" width="900" />
</p>

> 🎬 **Full 1080p Narrated Video Walkthroughs (with subtitles):** [English 1080p MP4](https://github.com/AlanWPY/obsidian-agent-mesh/releases/latest/download/AgentMesh_Demo_EN_1080p.mp4) · [中文 1080p 视频演示](https://github.com/AlanWPY/obsidian-agent-mesh/releases/latest/download/AgentMesh_Demo_ZH_1080p.mp4)

---

## Visual Tour

### 1. Mission Control Cockpit
Live mission cards with **dynamically computed progress bars** (weighted across subtasks + peer review verdicts), animated Lead -> Collaborator pipelines, **one-click `Auto-Orchestrate`**, an interactive **`+ New Mission` / Solo vs Lead+Collaborator Orchestrator Drawer** (with session binding & `--readonly` sandbox toggle), and fleet-wide KPI telemetry.

![Mission Control Dashboard](./docs/screenshots/01_mission_control_dashboard.png)

### 2. Clickable Mission Drill-Down Inspector
Click any mission to open the interactive Inspector showing every bound agent's **exact current task, goal, bound session ID, live runtime, token consumption, latest assistant output snippet**, and one-click actions (**Proactively Delegate to Collaborator**, **Read Latest Output**, **Open Review Note**).

![Mission Drill-Down Inspector](./docs/screenshots/02_mission_drilldown_inspector.png)

### 3. GitHub-Style Daily Token Heatmap Calendar
Visualize daily multi-agent token consumption across 26 weeks with per-agent filter pills and a 14-day velocity bar chart — available as a Cockpit tab, embedded in any Markdown note via ```` ```agent-mesh-calendar``` ````, and **automatically tinting Obsidian's `calendar-beta` sidebar** in GitHub-green intensity levels.

![Token Heatmap Calendar](./docs/screenshots/03_token_heatmap_calendar.png)

### 4. Auto-Detected Local Agent Fleet & Live Session Control Console
One-click **Scan & Configure Local Agents** auto-detects installed runtimes, installs the universal collaboration skill non-destructively (with backups & rollback), and provides a **Cross-Agent Live Console** for session-level dispatches and automatic active-writer fallbacks.

![Auto-Discovery & Live Console](./docs/screenshots/04_auto_discovery_and_live_console.png)

---

## One-Sentence Single-Agent Setup (Zero Friction)

Already use **Claude Code**, **Codex CLI**, **Gemini CLI**, **Aider**, or **Cursor**? Clone this repository and paste **one sentence** into any of your local agents:

```text
Read AGENT_BOOTSTRAP.md and set up AgentMesh for my Obsidian vault at "/path/to/your/ObsidianVault".
```

The agent follows [`AGENT_BOOTSTRAP.md`](./AGENT_BOOTSTRAP.md) deterministically:
1. Scans your OS (Windows / macOS / Linux) for installed peer AI agents.
2. Installs `skills/agent-mesh-orchestrator/SKILL.md` into every detected agent with timestamped `.bak` backups (`--rollback` supported).
3. Copies the compiled Obsidian plugin (`main.js`, `manifest.json`, `styles.css`, `bridge/`) and atomically registers `agent-mesh` in `.obsidian/community-plugins.json`.
4. Scaffolds `AgentMesh/` (`00_Mesh_Home.md`, `TASKS.md`, `BLACKBOARD.md`, `HANDOFFS/`, `REVIEWS/`) and refreshes `.agentmesh/telemetry.json`.
5. Runs a 1-step cross-agent discovery & handshake check.

---

## Architecture

```mermaid
flowchart LR
    subgraph Vault["Obsidian Vault (Human-Readable Markdown + JSON)"]
        Home["AgentMesh/00_Mesh_Home.md\n(agent-mesh-board & calendar)"]
        Tasks["AgentMesh/TASKS.md\n& BLACKBOARD.md"]
        Reviews["AgentMesh/HANDOFFS/\n& REVIEWS/"]
        Telemetry[".agentmesh/telemetry.json\n& command_queue.json"]
    end

    subgraph Plugin["Obsidian Plugin (Desktop + Mobile)"]
        Cockpit["Mission Control Cockpit\n& Drill-Down Inspector"]
        Heatmap["Token Heatmap Calendar"]
        Console["Cross-Agent Live Console"]
    end

    subgraph Bridge["Zero-Dependency Python Bridge"]
        Boot["bootstrap_agent_mesh.py\n(Auto-Discovery & Rollback)"]
        Ctrl["agent_mesh_bridge.py\n(Session Dispatch & Telemetry)"]
    end

    subgraph Agents["Local AI Agent Fleet"]
        Claude["Claude Code\n(claude -r ... --output-format json)"]
        Codex["Codex CLI\n(exec resume / queue --thread)"]
        Gemini["Gemini CLI / Antigravity\n(agentapi / gemini --resume)"]
        Aider["Aider / OpenCode / Custom CLI"]
    end

    Plugin <--> Telemetry
    Plugin --> Home
    Cockpit -->|"Desktop live exec / Mobile queue"| Bridge
    Ctrl <-->|"JSONL session logs + CLI dispatch"| Agents
    Agents <-->|"Read/Write Markdown"| Tasks
    Agents <-->|"Peer audit verdicts"| Reviews
    Boot -->|"Install SKILL.md"| Agents
```

---

## Why AgentMesh? (Comparison)

| Capability | **Obsidian AgentMesh** | LangGraph | CrewAI | AutoGen |
|---|---|---|---|---|
| **Primary Interface** | Native Obsidian Cockpit + Markdown Vault | Python Graph SDK | Python Role SDK | Python Conversation SDK |
| **Orchestrates Existing Local CLI Agents** (Claude Code, Codex, Gemini, Aider) | **Yes (first-class, session-resumable)** | Custom wrappers required | Custom wrappers required | Custom wrappers required |
| **Human-in-the-Loop Blackboard** | Native Obsidian notes, backlinks & graph | External UI / Studio | CLI / Enterprise UI | Terminal / Studio |
| **Zero Cloud / Zero External Dependencies** | **100% local-first (stdlib Python + Node)** | Requires Python package graph | Requires pip stack + telemetry | Requires pip stack |
| **Active-Writer Session Safety** | **Auto-fallback to `codex queue --thread`** | N/A | N/A | N/A |
| **Mobile Companion (`isDesktopOnly: false`)** | **Read + Vault command queue on iOS/Android** | No | No | No |
| **Token Heatmap & Fleet Telemetry** | **Built-in 26-week GitHub-style heatmap** | LangSmith (cloud) | External tracing | External logging |

---

## Supported Local Agents Matrix

| Agent Runtime | Auto-Discovery | Skill Auto-Install | Session Resume & Dispatch Strategy | Local Log Telemetry |
|---|---|---|---|---|
| **Claude Code** | `claude` + `~/.claude` | `~/.claude/skills/agent-mesh-orchestrator/` | `claude -r <id> -p "<msg>" --output-format json` | `~/.claude/projects/**/*.jsonl` |
| **Codex CLI** | `codex` + `~/.codex` | `~/.codex/skills/agent-mesh-orchestrator/` | `codex exec resume <id>` + auto fallback to `codex queue --thread` if rollout is actively written | `~/.codex/sessions/**/*.jsonl` |
| **Gemini CLI / Antigravity** | `gemini` / `agentapi` + `~/.gemini` | `~/.gemini/skills/agent-mesh-orchestrator/` | `agentapi send-message` or `gemini --resume <id> -p` | `~/.gemini/sessions/**/*.jsonl` |
| **Aider** | `aider` + `~/.aider` | `~/.aider/skills/agent-mesh-orchestrator/` | `aider --message "<msg>" --yes-always` | `~/.aider/sessions/**/*.jsonl` |
| **OpenCode** | `opencode` + `~/.opencode` | `~/.opencode/skills/agent-mesh-orchestrator/` | `opencode run --session <id>` | `~/.opencode/sessions/**/*.jsonl` |
| **Cursor CLI** | `cursor-agent` / `cursor` + `~/.cursor` | `~/.cursor/skills/agent-mesh-orchestrator/` | Generic CLI adapter | Workspace-indexed |
| **Qwen Code** | `qwen` + `~/.qwen` | `~/.qwen/skills/agent-mesh-orchestrator/` | Generic CLI adapter | Workspace-indexed |

---

## Manual Setup & CLI Reference

### 1. Build the Plugin (Zero `npm install` Required)

Requires Node.js `>=22.18` (built-in `module.stripTypeScriptTypes` bundles `src/*.ts` directly into `main.js` and runs offline/mobile static audits):

```bash
node build.mjs
```

### 2. Run Auto-Discovery & Vault Bootstrap

Preview first without touching any files:

```bash
python bridge/bootstrap_agent_mesh.py --vault "/path/to/your/vault" --dry-run
```

Apply installation (non-destructive, creates `.bak.<timestamp>` backups and rollback manifest):

```bash
python bridge/bootstrap_agent_mesh.py --vault "/path/to/your/vault" --apply
```

Undo anytime:

```bash
python bridge/bootstrap_agent_mesh.py --vault "/path/to/your/vault" --rollback
```

### 3. Bidirectional Session Bridge Commands

```bash
# Discover installed runtimes and resumable session counts
python bridge/agent_mesh_bridge.py discover --json

# Locate a specific session by UUID, working directory, or title
python bridge/agent_mesh_bridge.py locate-session --cwd "platform-auth" --json

# Dispatch a prompt safely to an existing session (supports --dry-run)
python bridge/agent_mesh_bridge.py send --agent codex --session "<SESSION_ID>" --message "Run unit tests" --json

# Read latest assistant replies from a peer session
python bridge/agent_mesh_bridge.py read-output --agent claude --session "<SESSION_ID>" --limit 3 --json

# Proactive Lead orchestration: detect pending/unaudited subtasks & propose or dispatch peer delegation
python bridge/agent_mesh_bridge.py orchestrate --vault "/path/to/your/vault" --json

# Refresh Obsidian cockpit telemetry (.agentmesh/telemetry.json)
python bridge/agent_mesh_bridge.py collect-telemetry --vault "/path/to/your/vault" --json
```

### 4. Markdown Codeblocks

Embed live mission boards or token heatmaps in any Obsidian note:

````markdown
```agent-mesh-board
status: active
```

```agent-mesh-calendar
agent: all
```
````

---

## Mobile Read & Queue Mode

`manifest.json` explicitly sets `"isDesktopOnly": false` and `build.mjs` enforces a static audit blocking unsafe top-level Node `require()` calls and external CDNs:
- **On Desktop**: Clicking **Scan & Configure Local Agents**, **Proactively Delegate**, or **Read Latest Output** executes the local Python bridge directly.
- **On Mobile (iOS / Android)**: The entire cockpit, inspector, and token heatmap render offline from `.agentmesh/telemetry.json`, while dispatch actions are cleanly queued into `.agentmesh/command_queue.json` for your desktop bridge to process upon Vault sync.

---

## Privacy & Local-First Design

- **Zero external CDNs or telemetry servers**: All UI assets, CSS, and bundled JS run 100% locally inside Obsidian.
- **Zero pip dependencies**: Both `bootstrap_agent_mesh.py` and `agent_mesh_bridge.py` use only the Python 3.9+ standard library.
- **Atomic writes & full rollback**: `.obsidian/community-plugins.json` and agent skill files are written atomically via temp-file swap (`os.replace`) with backup records in `.agentmesh/bootstrap_backup.json`.

---

## Running Tests

```bash
# Plugin analytics, heatmap, routing, and mock Obsidian onload() runtime tests
node --test tests/agent-mesh.test.mjs

# Python bootstrap (--dry-run/--apply/--rollback) & session bridge unit tests
python -m unittest discover -s tests -p "test_*.py" -v
```

---

## Roadmap

- [ ] Desktop background watcher daemon to auto-drain `.agentmesh/command_queue.json` from Obsidian Mobile
- [ ] Per-mission cost estimator (USD / token budget alerts by model tier)
- [ ] Obsidian Canvas export (`agent-mesh.canvas`) visualizing Lead -> Collaborator dependency graphs
- [ ] Native MCP server exposing AgentMesh mission state directly to MCP-capable editors

---

## License

[MIT](./LICENSE) © AgentMesh Contributors
