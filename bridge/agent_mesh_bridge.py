#!/usr/bin/env python3
"""
AgentMesh Cross-Platform Bidirectional Session Controller & Telemetry Bridge.

Pure Python 3.9+ standard library (zero external pip dependencies).
Subcommands:
  - discover           Auto-detect installed local agents & resumable sessions
  - list-sessions      List indexed local sessions across Codex, Claude Code, Gemini/Antigravity, Aider
  - locate-session     Locate a session by UUID, working directory (CWD), or title substring
  - send               Dispatch a message to an existing session with active-writer safety fallback
  - read-output        Read the latest assistant replies from a session's local log
  - orchestrate        Proactive Lead delegation check: find pending/unaudited tasks & dispatch to idle peers
  - collect-telemetry  Scan local logs & Vault tasks to refresh `.agentmesh/telemetry.json`
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import shutil
import subprocess
import sys
import time
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

SCRIPT_DIR = Path(__file__).resolve().parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

from bootstrap_agent_mesh import atomic_write_text, discover_local_agents, utc_now_iso


def _safe_iso_from_mtime(path: Path) -> str:
    try:
        ts = path.stat().st_mtime
        return dt.datetime.fromtimestamp(ts, tz=dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    except OSError:
        return utc_now_iso()


def _extract_text_from_content(content: Any) -> str:
    if isinstance(content, str):
        return content.strip()
    if isinstance(content, list):
        parts: List[str] = []
        for item in content:
            if isinstance(item, str):
                parts.append(item)
            elif isinstance(item, dict):
                txt = item.get("text") or item.get("content") or ""
                if isinstance(txt, str) and txt.strip():
                    parts.append(txt.strip())
        return "\n".join(parts).strip()
    if isinstance(content, dict):
        return str(content.get("text") or content.get("content") or "").strip()
    return ""


def parse_jsonl_session(
    log_path: Path,
    agent_id: str,
    agent_name: str,
) -> Dict[str, Any]:
    session_id = log_path.stem
    title = log_path.stem
    cwd = ""
    tokens_used = 0
    message_count = 0
    assistant_replies: List[str] = []
    daily_tokens: Dict[str, int] = {}

    try:
        with log_path.open("r", encoding="utf-8", errors="replace") as handle:
            for raw_line in handle:
                line = raw_line.strip()
                if not line:
                    continue
                try:
                    rec = json.loads(line)
                except json.JSONDecodeError:
                    continue

                if isinstance(rec, dict):
                    if rec.get("sessionId") or rec.get("session_id") or rec.get("id"):
                        cand = rec.get("sessionId") or rec.get("session_id")
                        if isinstance(cand, str) and cand.strip():
                            session_id = cand.strip()
                    if isinstance(rec.get("cwd"), str) and rec["cwd"].strip():
                        cwd = rec["cwd"].strip()
                    if isinstance(rec.get("title"), str) and rec["title"].strip():
                        title = rec["title"].strip()

                    payload = rec.get("payload") if isinstance(rec.get("payload"), dict) else rec
                    if isinstance(payload.get("cwd"), str) and payload["cwd"].strip():
                        cwd = payload["cwd"].strip()
                    if isinstance(payload.get("id"), str) and payload.get("type") == "session_meta":
                        session_id = payload["id"]

                    role = str(payload.get("role") or rec.get("role") or "").lower()
                    msg_obj = payload.get("message") if isinstance(payload.get("message"), dict) else payload
                    if not role and isinstance(msg_obj, dict):
                        role = str(msg_obj.get("role") or "").lower()

                    text = _extract_text_from_content(msg_obj.get("content") if isinstance(msg_obj, dict) else "")
                    if text:
                        message_count += 1
                        if role == "user" and title == log_path.stem:
                            title = text.splitlines()[0][:72]
                        if role == "assistant":
                            assistant_replies.append(text)

                    usage = (
                        payload.get("usage")
                        or (msg_obj.get("usage") if isinstance(msg_obj, dict) else None)
                        or rec.get("usage")
                    )
                    if isinstance(usage, dict):
                        step_tokens = int(
                            usage.get("total_tokens")
                            or (
                                int(usage.get("input_tokens", 0) or 0)
                                + int(usage.get("output_tokens", 0) or 0)
                            )
                        )
                        if step_tokens > 0:
                            tokens_used += step_tokens
                            ts_raw = str(rec.get("timestamp") or payload.get("timestamp") or "")
                            day_key = ts_raw[:10] if re.match(r"^\d{4}-\d{2}-\d{2}", ts_raw) else _safe_iso_from_mtime(log_path)[:10]
                            daily_tokens[day_key] = daily_tokens.get(day_key, 0) + step_tokens
    except OSError:
        pass

    mtime_age = max(0.0, time.time() - log_path.stat().st_mtime) if log_path.exists() else 9999.0
    status = "working" if mtime_age < 90 else ("waiting" if mtime_age < 1800 else "idle")

    return {
        "sessionId": session_id,
        "agentId": agent_id,
        "agentName": agent_name,
        "title": title,
        "cwd": cwd,
        "status": status,
        "lastActive": _safe_iso_from_mtime(log_path),
        "tokensUsed": tokens_used,
        "messageCount": message_count,
        "latestSnippet": (assistant_replies[-1][:240] if assistant_replies else ""),
        "assistantReplies": assistant_replies,
        "logPath": str(log_path),
        "dailyTokens": daily_tokens,
    }


def scan_all_sessions(home_dir: Optional[Path] = None) -> List[Dict[str, Any]]:
    home = home_dir if home_dir is not None else Path.home()
    roots: List[Tuple[str, str, Path]] = [
        ("codex", "Codex CLI", home / ".codex" / "sessions"),
        ("claude", "Claude Code", home / ".claude" / "projects"),
        ("gemini", "Gemini CLI", home / ".gemini" / "sessions"),
        ("aider", "Aider", home / ".aider" / "sessions"),
        ("opencode", "OpenCode", home / ".opencode" / "sessions"),
    ]

    sessions: List[Dict[str, Any]] = []
    for agent_id, agent_name, root in roots:
        if not root.exists():
            continue
        for jsonl_file in sorted(root.rglob("*.jsonl"), key=lambda p: p.stat().st_mtime, reverse=True):
            parsed = parse_jsonl_session(jsonl_file, agent_id, agent_name)
            sessions.append(parsed)

    sessions.sort(key=lambda s: s["lastActive"], reverse=True)
    return sessions


def locate_sessions(
    sessions: List[Dict[str, Any]],
    session_id: Optional[str] = None,
    cwd: Optional[str] = None,
    title: Optional[str] = None,
    agent_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    matched: List[Dict[str, Any]] = []
    for s in sessions:
        if agent_id and s["agentId"].lower() != agent_id.lower():
            continue
        if session_id and session_id.lower() not in s["sessionId"].lower():
            continue
        if cwd and cwd.lower().replace("\\", "/") not in s["cwd"].lower().replace("\\", "/"):
            continue
        if title and title.lower() not in s["title"].lower():
            continue
        matched.append(s)
    return matched


def is_rollout_actively_written(log_path: Optional[str], active_window_seconds: float = 15.0) -> bool:
    if not log_path:
        return False
    p = Path(log_path)
    if not p.exists():
        return False
    return (time.time() - p.stat().st_mtime) < active_window_seconds


def build_agent_dispatch_command(
    agent_id: str,
    session_id: str,
    message: str,
    active_writer_detected: bool = False,
) -> Tuple[List[str], str]:
    aid = agent_id.lower().strip()
    if aid == "codex":
        if active_writer_detected:
            return (
                ["codex", "queue", "--thread", session_id, message],
                "codex-queue-fallback",
            )
        return (
            ["codex", "exec", "resume", session_id, message],
            "codex-exec-resume",
        )
    if aid == "claude":
        return (
            ["claude", "-r", session_id, "-p", message, "--output-format", "json"],
            "claude-resume-json",
        )
    if aid in ("gemini", "antigravity"):
        if shutil.which("agentapi"):
            return (
                ["agentapi", "send-message", "--conversation", session_id, "--message", message],
                "agentapi-send-message",
            )
        return (
            ["gemini", "--resume", session_id, "-p", message],
            "gemini-cli-resume",
        )
    if aid == "aider":
        return (
            ["aider", "--message", message, "--yes-always"],
            "aider-cli-message",
        )
    if aid == "opencode":
        return (
            ["opencode", "run", "--session", session_id, message],
            "opencode-session-run",
        )
    return ([aid, "--session", session_id, "--message", message], "generic-cli-adapter")


def send_to_session(
    agent_id: str,
    session_id: str,
    message: str,
    home_dir: Optional[Path] = None,
    dry_run: bool = False,
    force_active_writer: bool = False,
    timeout_seconds: int = 120,
) -> Dict[str, Any]:
    sessions = scan_all_sessions(home_dir=home_dir)
    matches = locate_sessions(sessions, session_id=session_id, agent_id=agent_id)
    log_path = matches[0]["logPath"] if matches else None

    active_writer = force_active_writer or (
        agent_id.lower() == "codex" and is_rollout_actively_written(log_path)
    )
    cmd, strategy = build_agent_dispatch_command(
        agent_id=agent_id,
        session_id=session_id,
        message=message,
        active_writer_detected=active_writer,
    )

    result: Dict[str, Any] = {
        "ok": True,
        "agentId": agent_id,
        "sessionId": session_id,
        "strategy": strategy,
        "activeWriterFallback": active_writer,
        "command": cmd,
        "dryRun": dry_run,
        "logPath": log_path,
        "timestamp": utc_now_iso(),
    }

    if dry_run:
        result["stdout"] = f"[dry-run] Would run: {' '.join(cmd)}"
        return result

    binary = shutil.which(cmd[0])
    if not binary:
        result["ok"] = False
        result["stderr"] = f"Executable `{cmd[0]}` not found on PATH."
        return result

    try:
        proc = subprocess.run(
            [binary, *cmd[1:]],
            capture_output=True,
            text=True,
            timeout=timeout_seconds,
            check=False,
        )
        result["ok"] = proc.returncode == 0
        result["exitCode"] = proc.returncode
        result["stdout"] = proc.stdout.strip()
        result["stderr"] = proc.stderr.strip()
    except subprocess.TimeoutExpired:
        result["ok"] = False
        result["stderr"] = f"Command timed out after {timeout_seconds}s"
    return result


def read_session_output(
    agent_id: str,
    session_id: str,
    limit: int = 3,
    home_dir: Optional[Path] = None,
) -> Dict[str, Any]:
    sessions = scan_all_sessions(home_dir=home_dir)
    matches = locate_sessions(sessions, session_id=session_id, agent_id=agent_id)
    if not matches:
        return {
            "ok": False,
            "agentId": agent_id,
            "sessionId": session_id,
            "replies": [],
            "error": f"No local session log matching agent={agent_id} session={session_id}",
        }
    target = matches[0]
    replies = target.get("assistantReplies", [])[-max(1, limit) :]
    return {
        "ok": True,
        "agentId": target["agentId"],
        "sessionId": target["sessionId"],
        "title": target["title"],
        "logPath": target["logPath"],
        "replies": replies,
        "latestReply": replies[-1] if replies else "",
    }


def parse_vault_tasks(vault_path: Path) -> List[Dict[str, Any]]:
    tasks_file = vault_path / "AgentMesh" / "TASKS.md"
    if not tasks_file.exists():
        return []
    missions: List[Dict[str, Any]] = []
    current: Optional[Dict[str, Any]] = None
    task_counter = 1

    for raw_line in tasks_file.read_text(encoding="utf-8", errors="replace").splitlines():
        line = raw_line.strip()
        heading = re.match(r"^##\s+([A-Za-z0-9_-]+)\s*[·:\-]\s*(.+)$", line)
        if heading:
            current = {
                "id": heading.group(1).strip(),
                "title": heading.group(2).strip(),
                "tasks": [],
            }
            missions.append(current)
            continue

        item = re.match(r"^-\s+\[([ xX])\]\s+(.+)$", line)
        if item and current is not None:
            completed = item.group(1).lower() == "x"
            text = item.group(2).strip()
            audited = "[audited]" in text.lower() or "✓" in text
            owner_match = re.search(r"@([a-zA-Z0-9_-]+)", text)
            owner = owner_match.group(1).lower() if owner_match else "unassigned"
            current["tasks"].append(
                {
                    "id": f"T-{task_counter:03d}",
                    "title": text,
                    "ownerAgentId": owner,
                    "completed": completed,
                    "audited": audited,
                }
            )
            task_counter += 1
    return missions


def run_proactive_orchestration(
    vault_path: Path,
    home_dir: Optional[Path] = None,
    dispatch: bool = False,
) -> Dict[str, Any]:
    agents = discover_local_agents(home_dir=home_dir, probe_versions=False)
    sessions = scan_all_sessions(home_dir=home_dir)
    missions = parse_vault_tasks(vault_path)

    idle_agents = [a for a in agents if a["installed"] and a["status"] in ("idle", "waiting")]
    recommendations: List[Dict[str, Any]] = []

    for m in missions:
        for task in m["tasks"]:
            needs_work = (not task["completed"]) or (task["completed"] and not task["audited"])
            if not needs_work:
                continue
            action_kind = "peer-audit" if task["completed"] else "execute-subtask"
            candidate = next(
                (a for a in idle_agents if a["id"] != task["ownerAgentId"]),
                idle_agents[0] if idle_agents else None,
            )
            if not candidate:
                continue
            cand_sessions = [s for s in sessions if s["agentId"] == candidate["id"]]
            target_session = cand_sessions[0]["sessionId"] if cand_sessions else f"new-{candidate['id']}-session"
            prompt = (
                f"[AgentMesh Orchestrator · {m['id']} / {task['id']}] "
                f"Action={action_kind}: {task['title']}"
            )
            rec: Dict[str, Any] = {
                "missionId": m["id"],
                "taskId": task["id"],
                "taskTitle": task["title"],
                "action": action_kind,
                "targetAgentId": candidate["id"],
                "targetSessionId": target_session,
                "prompt": prompt,
                "dispatched": False,
            }
            if dispatch:
                send_res = send_to_session(
                    agent_id=candidate["id"],
                    session_id=target_session,
                    message=prompt,
                    home_dir=home_dir,
                    dry_run=False,
                )
                rec["dispatched"] = bool(send_res.get("ok"))
                rec["dispatchResult"] = send_res
            recommendations.append(rec)

    return {
        "ok": True,
        "timestamp": utc_now_iso(),
        "vaultPath": str(vault_path),
        "pendingCount": len(recommendations),
        "recommendations": recommendations,
    }


def collect_telemetry(
    vault_path: Path,
    home_dir: Optional[Path] = None,
    write_file: bool = True,
) -> Dict[str, Any]:
    agents = discover_local_agents(home_dir=home_dir, probe_versions=False)
    sessions = scan_all_sessions(home_dir=home_dir)
    parsed_missions = parse_vault_tasks(vault_path)

    # Aggregate session counts, tokens, and daily calendar per agent
    by_agent_tokens: Dict[str, int] = {}
    by_agent_sessions: Dict[str, int] = {}
    daily_map: Dict[str, Dict[str, Any]] = {}

    for s in sessions:
        aid = s["agentId"]
        by_agent_tokens[aid] = by_agent_tokens.get(aid, 0) + int(s["tokensUsed"])
        by_agent_sessions[aid] = by_agent_sessions.get(aid, 0) + 1
        for day_key, tok in s.get("dailyTokens", {}).items():
            entry = daily_map.setdefault(
                day_key,
                {"date": day_key, "totalTokens": 0, "byAgent": {}, "sessionsCount": 0},
            )
            entry["totalTokens"] += int(tok)
            entry["byAgent"][aid] = entry["byAgent"].get(aid, 0) + int(tok)
            entry["sessionsCount"] += 1

    for a in agents:
        aid = a["id"]
        a["resumableSessions"] = by_agent_sessions.get(aid, 0)
        a["totalTokens"] = by_agent_tokens.get(aid, 0)
        if any(s["agentId"] == aid and s["status"] == "working" for s in sessions):
            a["status"] = "working"

    missions_payload: List[Dict[str, Any]] = []
    installed_ids = [a["id"] for a in agents if a["installed"]]
    lead_default = installed_ids[0] if installed_ids else "claude"

    for pm in parsed_missions:
        tasks = pm["tasks"]
        done_count = sum(1 for t in tasks if t["completed"])
        status = "completed" if (tasks and done_count == len(tasks)) else "active"
        assignments = []
        for s in sessions[:3]:
            assignments.append(
                {
                    "agentId": s["agentId"],
                    "agentName": s["agentName"],
                    "role": "lead" if s["agentId"] == lead_default else "collaborator",
                    "status": s["status"],
                    "currentTask": s["title"],
                    "goal": f"Deliver verified subtasks for {pm['title']}",
                    "sessionId": s["sessionId"],
                    "runtimeSeconds": 180,
                    "tokensUsed": s["tokensUsed"],
                    "latestOutput": s["latestSnippet"] or "Awaiting next turn.",
                    "updatedAt": s["lastActive"],
                }
            )
        missions_payload.append(
            {
                "id": pm["id"],
                "title": pm["title"],
                "category": "Workspace Mission",
                "summary": f"Tracked via AgentMesh/TASKS.md ({done_count}/{len(tasks)} subtasks complete).",
                "status": status,
                "priority": "P1",
                "leadAgentId": lead_default,
                "collaboratorIds": [i for i in installed_ids if i != lead_default][:2],
                "tasks": tasks,
                "reviews": [],
                "assignments": assignments,
                "reviewNotePath": f"AgentMesh/REVIEWS/REV-{pm['id']}.md",
                "updatedAt": utc_now_iso(),
                "totalTokens": sum(a["tokensUsed"] for a in assignments),
            }
        )

    clean_sessions = [
        {k: v for k, v in s.items() if k not in ("assistantReplies", "dailyTokens", "logPath")}
        for s in sessions
    ]
    daily_tokens = sorted(daily_map.values(), key=lambda d: d["date"])

    telemetry = {
        "schemaVersion": "1.0.0",
        "generatedAt": utc_now_iso(),
        "mode": "live",
        "vaultName": vault_path.name,
        "missions": missions_payload,
        "agents": agents,
        "sessions": clean_sessions,
        "dailyTokens": daily_tokens,
        "consoleLogs": [
            {
                "id": f"LOG-TEL-{int(time.time())}",
                "timestamp": utc_now_iso()[11:19],
                "direction": "system",
                "fromAgent": "Telemetry Collector",
                "toAgent": "Obsidian Cockpit",
                "sessionId": "local-bridge",
                "message": f"Collected {len(clean_sessions)} sessions across {sum(1 for a in agents if a['installed'])} installed agents.",
            }
        ],
    }

    if write_file:
        out_path = vault_path / ".agentmesh" / "telemetry.json"
        atomic_write_text(out_path, json.dumps(telemetry, indent=2, ensure_ascii=False) + "\n")
    return telemetry


def build_cli() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="AgentMesh cross-platform bidirectional session bridge & telemetry collector.",
    )
    parser.add_argument("--home-dir", help="Override user home directory for session discovery.")
    sub = parser.add_subparsers(dest="command", required=True)

    p_disc = sub.add_parser("discover", help="Auto-detect installed local agents and resumable sessions.")
    p_disc.add_argument("--json", action="store_true")

    p_list = sub.add_parser("list-sessions", help="List discovered local agent sessions.")
    p_list.add_argument("--agent", help="Filter by agent id.")
    p_list.add_argument("--json", action="store_true")

    p_loc = sub.add_parser("locate-session", help="Locate sessions by UUID, CWD, or title substring.")
    p_loc.add_argument("--session", help="UUID or partial session ID.")
    p_loc.add_argument("--cwd", help="Working directory substring.")
    p_loc.add_argument("--title", help="Title substring.")
    p_loc.add_argument("--agent", help="Agent ID filter.")
    p_loc.add_argument("--json", action="store_true")

    p_send = sub.add_parser("send", help="Send a prompt to an existing session.")
    p_send.add_argument("--agent", required=True)
    p_send.add_argument("--session", required=True)
    p_send.add_argument("--message", required=True)
    p_send.add_argument("--dry-run", action="store_true")
    p_send.add_argument("--json", action="store_true")

    p_read = sub.add_parser("read-output", help="Read latest assistant replies from a session log.")
    p_read.add_argument("--agent", required=True)
    p_read.add_argument("--session", required=True)
    p_read.add_argument("--limit", type=int, default=3)
    p_read.add_argument("--json", action="store_true")

    p_orch = sub.add_parser("orchestrate", help="Detect pending/unaudited subtasks and propose or dispatch peer delegation.")
    p_orch.add_argument("--vault", required=True)
    p_orch.add_argument("--dispatch", action="store_true", help="Execute live dispatches instead of dry recommendation plan.")
    p_orch.add_argument("--json", action="store_true")

    p_tel = sub.add_parser("collect-telemetry", help="Collect local agent telemetry into `.agentmesh/telemetry.json`.")
    p_tel.add_argument("--vault", required=True)
    p_tel.add_argument("--no-write", action="store_true")
    p_tel.add_argument("--json", action="store_true")

    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_cli()
    args = parser.parse_args(argv)
    home_dir = Path(args.home_dir).expanduser().resolve() if args.home_dir else None

    if args.command == "discover":
        agents = discover_local_agents(home_dir=home_dir, probe_versions=False)
        sessions = scan_all_sessions(home_dir=home_dir)
        for a in agents:
            a["resumableSessions"] = sum(1 for s in sessions if s["agentId"] == a["id"])
        out: Any = {"agents": agents, "sessionCount": len(sessions)}
    elif args.command == "list-sessions":
        sessions = scan_all_sessions(home_dir=home_dir)
        if args.agent:
            sessions = [s for s in sessions if s["agentId"].lower() == args.agent.lower()]
        out = [
            {k: v for k, v in s.items() if k not in ("assistantReplies", "dailyTokens")}
            for s in sessions
        ]
    elif args.command == "locate-session":
        sessions = scan_all_sessions(home_dir=home_dir)
        matched = locate_sessions(
            sessions,
            session_id=args.session,
            cwd=args.cwd,
            title=args.title,
            agent_id=args.agent,
        )
        out = [
            {k: v for k, v in s.items() if k not in ("assistantReplies", "dailyTokens")}
            for s in matched
        ]
    elif args.command == "send":
        out = send_to_session(
            agent_id=args.agent,
            session_id=args.session,
            message=args.message,
            home_dir=home_dir,
            dry_run=bool(args.dry_run),
        )
    elif args.command == "read-output":
        out = read_session_output(
            agent_id=args.agent,
            session_id=args.session,
            limit=args.limit,
            home_dir=home_dir,
        )
    elif args.command == "orchestrate":
        out = run_proactive_orchestration(
            vault_path=Path(args.vault).expanduser().resolve(),
            home_dir=home_dir,
            dispatch=bool(args.dispatch),
        )
    elif args.command == "collect-telemetry":
        out = collect_telemetry(
            vault_path=Path(args.vault).expanduser().resolve(),
            home_dir=home_dir,
            write_file=not bool(args.no_write),
        )
    else:
        parser.error("Unknown command")
        return 2

    if getattr(args, "json", False):
        print(json.dumps(out, indent=2, ensure_ascii=False))
    else:
        print(json.dumps(out, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
