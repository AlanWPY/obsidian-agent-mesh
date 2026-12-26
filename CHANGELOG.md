# Changelog

All notable changes to **AgentMesh — Multi-Agent Orchestrator** will be documented in this file.

## [1.1.1] - 2026-12-27

### Changed
- **Official Obsidian Community Plugin Registry Compliance**: Updated `manifest.json` `id` to `agent-mesh` (removing the forbidden `obsidian-` prefix), shortened command IDs (`open-cockpit`, `open-token-calendar`, `scan-local-agents`), and refined plugin description to satisfy `obsidianmd/obsidian-releases` automated checks.
- **Community Health Files**: Added `.github/ISSUE_TEMPLATE/` (Bug Report & Feature Request), `PULL_REQUEST_TEMPLATE.md`, and `CONTRIBUTING.md`.

## [1.1.0] - 2026-12-27

### Added
- **Interactive Mission Composer & Solo/Collab Orchestrator Drawer**: Create new missions or reassign Lead + Collaborator pipelines directly inside Mission Control, bind exact resumable session IDs from a dropdown, and toggle `--readonly` sandbox mode for safe peer code reviews.
- **One-Click `Auto-Orchestrate` Header Action**: Triggers proactive Lead orchestration (`agent_mesh_bridge.py orchestrate`) across all active missions with automatic Mobile queue fallback.
- **Live `calendar-beta` Sidebar Heatmap Tinting (`src/calendar-tinter.ts`)**: Progressively shades Obsidian's native Calendar sidebar day cells in GitHub-green intensity levels based on daily multi-agent token usage with hover tooltips.

## [1.0.0] - 2026-12-23

### Added
- **Mission Control Cockpit View**: Live mission cards with dynamically computed progress bars (tasks + peer reviews), Lead + Collaborator animated pipeline badges, and fleet KPI strip.
- **Clickable Mission Drill-Down Inspector**: Interactive detail drawer inspecting every active agent's exact task, objective, bound session ID, runtime duration, token consumption, latest assistant reply preview, and one-click dispatch actions ("Read Latest Output", "Proactively Delegate to Collaborator", "Open Review Note").
- **One-Click Local Agent Auto-Discovery & Environment Bootstrap**: `bridge/bootstrap_agent_mesh.py` (zero external Python dependencies) scans Windows/macOS/Linux for Claude Code, Codex CLI, Gemini CLI / Antigravity, Aider, OpenCode, Cursor CLI, and Qwen Code, installs `skills/agent-mesh-orchestrator/SKILL.md` non-destructively with backups & rollback, scaffolds `AgentMesh/` Vault notes, and atomically registers the plugin.
- **Bidirectional Session Control Bridge**: `bridge/agent_mesh_bridge.py` supports `discover`, `list-sessions`, `locate-session`, `send`, `read-output`, `orchestrate`, and `collect-telemetry`.
- **GitHub-Style Daily Token Heatmap Calendar**: Interactive heatmap calendar with per-agent filter pills and 14-day breakdown via both Cockpit Tab and `agent-mesh-calendar` Markdown codeblock.
- **Cross-Agent Live Console**: Real-time dispatch/response log across Lead and Collaborator sessions.
- **Mobile Read & Queue Mode (`isDesktopOnly: false`)**: Full offline visualization on iOS/Android with Vault-backed command queue (`.agentmesh/command_queue.json`).
- **Single-Prompt Agent Bootstrap (`AGENT_BOOTSTRAP.md`)**: One-sentence zero-friction installation guide executable by any local AI coding agent.
