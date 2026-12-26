---
name: agent-mesh-orchestrator
description: Universal local-first cross-agent collaboration, session delegation, peer review, and Obsidian Mission Control orchestration protocol. Use whenever acting as a Lead or Collaborator agent inside an AgentMesh-managed Obsidian vault.
---

# AgentMesh Cross-Agent Orchestration Skill

You are operating inside a **local-first multi-agent mesh** coordinated through an Obsidian vault (`AgentMesh/`) and the bidirectional CLI session bridge (`bridge/agent_mesh_bridge.py`).

## 1. Core Roles & Proactive Lead Delegation

When you are assigned a mission as **Lead Agent**, do NOT work in isolation if peer agents are installed and idle:

1. **Discover active peers first**:
   ```bash
   python bridge/agent_mesh_bridge.py discover --json
   ```
2. **Decompose into specialist slices**:
   - **Lead Agent**: Owns mission architecture, task graph (`AgentMesh/TASKS.md`), integration verification, and final synthesis.
   - **Collaborator Agent**: Owns isolated implementation slices, benchmarks, or test harnesses.
   - **Independent Reviewer**: Must be a **different agent runtime** from the implementer whenever two or more agents are available. Audits diffs, runs tests, and writes a verdict note to `AgentMesh/REVIEWS/`.
3. **Proactively delegate pending or unaudited subtasks**:
   Run the orchestrator check whenever a subtask finishes or stalls:
   ```bash
   python bridge/agent_mesh_bridge.py orchestrate --vault "<VAULT_PATH>" --json
   ```
   Or dispatch directly to an existing peer session:
   ```bash
   python bridge/agent_mesh_bridge.py send --agent codex --session "<SESSION_ID>" --message "<CLEAR_TASK_AND_DONE_CRITERIA>" --json
   ```
4. **Read back peer outputs deterministically**:
   ```bash
   python bridge/agent_mesh_bridge.py read-output --agent codex --session "<SESSION_ID>" --limit 3 --json
   ```

## 2. Obsidian Vault Blackboard Contract

All agents share the same human-readable Markdown state inside `<VAULT_PATH>/AgentMesh/`:

| Path | Owner | Purpose |
|---|---|---|
| `AgentMesh/00_Mesh_Home.md` | All | Embedded `agent-mesh-board` and `agent-mesh-calendar` live dashboard |
| `AgentMesh/TASKS.md` | Lead | Canonical mission checklist and subtask ownership |
| `AgentMesh/BLACKBOARD.md` | All | Timestamped cross-agent announcements, blockers, and handoff links |
| `AgentMesh/HANDOFFS/` | Lead -> Peer | Structured delegation briefs (`HO-YYYYMMDD-<slug>.md`) |
| `AgentMesh/REVIEWS/` | Reviewer | Independent peer audit verdicts (`REV-<mission>-<slug>.md`) |
| `.agentmesh/telemetry.json` | Bridge | Machine-readable cockpit telemetry refreshed via `collect-telemetry` |

## 3. Handoff & Peer Review Standard

Every cross-agent handoff message MUST state:
- **Mission ID & Subtask ID**
- **Target workspace / file paths**
- **Exact verification command** (unit test, linter, benchmark)
- **Output artifact path** (e.g., `AgentMesh/REVIEWS/REV-MSN-001.md`)

## 4. Safety & Non-Destructive Red Lines

1. **Never kill or corrupt another agent's active session**: When a Codex rollout file is actively locked/written, `agent_mesh_bridge.py send` automatically falls back to `codex queue --thread` instead of spawning a conflicting writer.
2. **Never fabricate metrics or test results**: Every reported count, latency, or pass rate must come from command output or persisted JSON.
3. **Keep telemetry fresh**: After completing a milestone or review, run:
   ```bash
   python bridge/agent_mesh_bridge.py collect-telemetry --vault "<VAULT_PATH>" --json
   ```
4. **Mobile command queue**: If `.agentmesh/command_queue.json` contains entries queued from Obsidian Mobile, process them and update their `status` to `executed`.
