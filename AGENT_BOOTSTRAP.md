# AgentMesh — Single-Agent Zero-Friction Auto-Setup Guide

> **For Users:** Copy and paste **one single sentence** into ANY local AI coding agent (Claude Code, Codex CLI, Gemini CLI, Aider, OpenCode, or Cursor):
>
> ```text
> Read AGENT_BOOTSTRAP.md and set up AgentMesh for my Obsidian vault at "<YOUR_VAULT_PATH>".
> ```

---

## Deterministic Execution Protocol (For the Executing AI Agent)

When a user gives you this file and a target `<VAULT_PATH>`, execute the following 5 steps in order without asking unnecessary follow-up questions.

### Step 1 — Verify Environment (Node + Python 3.9+)

Check that Python 3.9+ is available (zero pip installs are needed — the bridge uses only the Python standard library):

```bash
python --version || python3 --version
```

If `main.js` is not yet compiled (or if you modified `src/`), build it with zero npm dependencies using Node 22.18+ / 24+:

```bash
node build.mjs
```

### Step 2 — Preview Auto-Discovery (`--dry-run`)

Run a read-only scan to see which local peer agents exist on this machine (Claude Code, Codex CLI, Gemini CLI, Aider, OpenCode, Cursor CLI, Qwen Code):

```bash
python bridge/bootstrap_agent_mesh.py --vault "<VAULT_PATH>" --dry-run --json
```

Verify that:
- `vaultPath` resolves to the user's Obsidian vault.
- Every installed local agent appears in `agents[]` with `"installed": true`.

### Step 3 — Apply Non-Destructive Installation (`--apply`)

Install the plugin bundle, atomically register `obsidian-agent-mesh` in `.obsidian/community-plugins.json`, scaffold `AgentMesh/` Markdown notes, and install `skills/agent-mesh-orchestrator/SKILL.md` into every detected peer agent (automatic `.bak.<timestamp>` backups are created before overwriting any existing skill):

```bash
python bridge/bootstrap_agent_mesh.py --vault "<VAULT_PATH>" --apply --json
```

*(Note: Every change is reversible via `python bridge/bootstrap_agent_mesh.py --vault "<VAULT_PATH>" --rollback`.)*

### Step 4 — Collect Initial Live Telemetry

Scan local session logs and populate `<VAULT_PATH>/.agentmesh/telemetry.json` so Obsidian's Mission Control Cockpit displays real local agent sessions and token telemetry immediately:

```bash
python bridge/agent_mesh_bridge.py collect-telemetry --vault "<VAULT_PATH>" --json
```

### Step 5 — Run a 1-Step Cross-Agent Handshake Check

1. Verify peer discovery and proactive orchestration detection:
   ```bash
   python bridge/agent_mesh_bridge.py discover --json
   python bridge/agent_mesh_bridge.py orchestrate --vault "<VAULT_PATH>" --json
   ```
2. If a peer agent has an existing resumable session, test a safe dry-run dispatch:
   ```bash
   python bridge/agent_mesh_bridge.py send --agent <PEER_AGENT> --session <SESSION_ID> --message "AgentMesh handshake ping" --dry-run --json
   ```
3. Report back to the user with:
   - List of auto-detected local agents & installed skill paths
   - Confirmation that `obsidian-agent-mesh` is registered in `.obsidian/community-plugins.json`
   - Reminder to reload Obsidian (or enable Community Plugins if disabled) and click the **AgentMesh** network icon in the left ribbon to open the **Mission Control Cockpit**!
