#!/usr/bin/env python3
"""
AgentMesh Zero-Friction Cross-Platform Bootstrap & Auto-Discovery Tool.

Pure Python 3.9+ standard library (zero external pip dependencies).
Capabilities:
  - Scans Windows/macOS/Linux for installed local AI agents
    (claude, codex, gemini, agentapi, aider, opencode, cursor, qwen)
  - Non-destructively installs `skills/agent-mesh-orchestrator/SKILL.md` into
    every detected agent's skill directory with timestamped backups
  - Supports `--dry-run`, `--apply`, and `--rollback`
  - Scaffolds the Obsidian Vault (`AgentMesh/` notes + `.agentmesh/telemetry.json`)
  - Atomically registers `obsidian-agent-mesh` in `.obsidian/community-plugins.json`
    and copies the compiled plugin files (`main.js`, `manifest.json`, `styles.css`)
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import platform
import shutil
import subprocess
import sys
import tempfile
from dataclasses import dataclass, asdict
from pathlib import Path
from typing import Any, Dict, List, Optional

PLUGIN_ID = "obsidian-agent-mesh"
SKILL_DIR_NAME = "agent-mesh-orchestrator"
ROLLBACK_MANIFEST_REL = ".agentmesh/bootstrap_backup.json"


@dataclass
class AgentSpec:
    id: str
    name: str
    cli_commands: List[str]
    home_dirs: List[str]
    skill_subpath: str
    capabilities: List[str]


AGENT_SPECS: List[AgentSpec] = [
    AgentSpec(
        id="claude",
        name="Claude Code",
        cli_commands=["claude"],
        home_dirs=[".claude"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["architecture", "code-review", "multi-file-refactor", "session-resume"],
    ),
    AgentSpec(
        id="codex",
        name="Codex CLI",
        cli_commands=["codex"],
        home_dirs=[".codex"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["systems-code", "benchmarking", "queue-resume", "sandbox-exec"],
    ),
    AgentSpec(
        id="gemini",
        name="Gemini CLI",
        cli_commands=["gemini", "agentapi"],
        home_dirs=[".gemini"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["security-audit", "long-context", "e2e-testing", "agentapi"],
    ),
    AgentSpec(
        id="aider",
        name="Aider",
        cli_commands=["aider"],
        home_dirs=[".aider"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["git-diffs", "ci-workflows", "test-authoring"],
    ),
    AgentSpec(
        id="opencode",
        name="OpenCode",
        cli_commands=["opencode"],
        home_dirs=[".opencode", ".config/opencode"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["terminal-agent", "custom-providers"],
    ),
    AgentSpec(
        id="cursor",
        name="Cursor CLI",
        cli_commands=["cursor-agent", "cursor"],
        home_dirs=[".cursor"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["ide-sync", "inline-edit"],
    ),
    AgentSpec(
        id="qwen",
        name="Qwen Code",
        cli_commands=["qwen"],
        home_dirs=[".qwen"],
        skill_subpath="skills/agent-mesh-orchestrator/SKILL.md",
        capabilities=["code-generation", "local-llm"],
    ),
]


def utc_now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def repo_root() -> Path:
    return Path(__file__).resolve().parent.parent


def probe_cli_version(binary_path: str) -> str:
    if not binary_path:
        return "—"
    try:
        proc = subprocess.run(
            [binary_path, "--version"],
            capture_output=True,
            text=True,
            timeout=3,
            check=False,
        )
        out = (proc.stdout or proc.stderr or "").strip().splitlines()
        if out:
            return out[0][:48]
    except Exception:
        pass
    return "detected"


def discover_local_agents(
    home_dir: Optional[Path] = None,
    probe_versions: bool = True,
) -> List[Dict[str, Any]]:
    home = home_dir if home_dir is not None else Path.home()
    results: List[Dict[str, Any]] = []

    for spec in AGENT_SPECS:
        found_bin = ""
        found_cmd = spec.cli_commands[0]
        for cmd in spec.cli_commands:
            resolved = shutil.which(cmd)
            if resolved:
                found_bin = resolved
                found_cmd = cmd
                break

        found_home: Optional[Path] = None
        for rel_dir in spec.home_dirs:
            candidate = home / rel_dir
            if candidate.exists():
                found_home = candidate
                break

        installed = bool(found_bin or found_home)
        target_home = found_home if found_home is not None else (home / spec.home_dirs[0])
        skill_target = target_home / spec.skill_subpath
        version = probe_cli_version(found_bin) if (installed and probe_versions and found_bin) else ("config-dir" if installed else "—")

        results.append(
            {
                "id": spec.id,
                "name": spec.name,
                "cliCommand": found_cmd,
                "installed": installed,
                "version": version,
                "binaryPath": found_bin,
                "homeDir": str(target_home),
                "skillInstalled": skill_target.exists(),
                "skillPath": str(skill_target),
                "status": "idle" if installed else "offline",
                "resumableSessions": 0,
                "totalTokens": 0,
                "capabilities": list(spec.capabilities),
            }
        )
    return results


def atomic_write_text(path: Path, content: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(prefix=".tmp_am_", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(content)
        os.replace(tmp_name, path)
    except Exception:
        if os.path.exists(tmp_name):
            os.unlink(tmp_name)
        raise


def atomic_register_community_plugin(vault_path: Path, plugin_id: str = PLUGIN_ID) -> Dict[str, Any]:
    obsidian_dir = vault_path / ".obsidian"
    obsidian_dir.mkdir(parents=True, exist_ok=True)
    cfg_path = obsidian_dir / "community-plugins.json"

    existing: List[str] = []
    existed_before = cfg_path.exists()
    original_raw: Optional[str] = None
    if existed_before:
        original_raw = cfg_path.read_text(encoding="utf-8")
        try:
            parsed = json.loads(original_raw)
            if isinstance(parsed, list):
                existing = [str(item) for item in parsed]
        except json.JSONDecodeError:
            existing = []

    already_registered = plugin_id in existing
    if not already_registered:
        existing.append(plugin_id)
        atomic_write_text(cfg_path, json.dumps(existing, indent=2) + "\n")

    return {
        "path": str(cfg_path),
        "pluginId": plugin_id,
        "alreadyRegistered": already_registered,
        "existedBefore": existed_before,
        "originalRaw": original_raw,
    }


def copy_plugin_artifacts(vault_path: Path, source_root: Path) -> List[str]:
    plugin_dest = vault_path / ".obsidian" / "plugins" / PLUGIN_ID
    plugin_dest.mkdir(parents=True, exist_ok=True)
    copied: List[str] = []

    for filename in ("main.js", "manifest.json", "styles.css"):
        src = source_root / filename
        if src.exists():
            dst = plugin_dest / filename
            shutil.copy2(src, dst)
            copied.append(str(dst))

    bridge_src = source_root / "bridge"
    if bridge_src.is_dir():
        bridge_dst = plugin_dest / "bridge"
        bridge_dst.mkdir(parents=True, exist_ok=True)
        for py_file in bridge_src.glob("*.py"):
            dst = bridge_dst / py_file.name
            shutil.copy2(py_file, dst)
            copied.append(str(dst))

    return copied


def scaffold_vault_files(vault_path: Path, agents: List[Dict[str, Any]]) -> List[str]:
    created: List[str] = []
    mesh_dir = vault_path / "AgentMesh"
    for sub in (mesh_dir, mesh_dir / "HANDOFFS", mesh_dir / "REVIEWS", vault_path / ".agentmesh"):
        sub.mkdir(parents=True, exist_ok=True)

    templates: Dict[Path, str] = {
        mesh_dir / "00_Mesh_Home.md": (
            "# AgentMesh Mission Control\n\n"
            "Local-first multi-agent orchestration cockpit inside Obsidian.\n\n"
            "## Active Missions\n\n"
            "```agent-mesh-board\n"
            "status: active\n"
            "```\n\n"
            "## Daily Token Consumption\n\n"
            "```agent-mesh-calendar\n"
            "agent: all\n"
            "```\n\n"
            "- [[TASKS|Mission Task Graph]]\n"
            "- [[BLACKBOARD|Cross-Agent Blackboard]]\n"
        ),
        mesh_dir / "TASKS.md": (
            "# AgentMesh Task Graph\n\n"
            "## MSN-001 · Platform Bootstrap & Verification\n"
            "- [x] Auto-discover local AI agents\n"
            "- [x] Install `agent-mesh-orchestrator` skill\n"
            "- [ ] Run first cross-agent handshake & peer review\n"
        ),
        mesh_dir / "BLACKBOARD.md": (
            "# Cross-Agent Blackboard\n\n"
            f"- `{utc_now_iso()}` **[Bootstrap]** Initialized AgentMesh vault scaffold. "
            f"Detected {sum(1 for a in agents if a['installed'])} local agent runtimes.\n"
        ),
    }

    for path, content in templates.items():
        if not path.exists():
            atomic_write_text(path, content)
            created.append(str(path))

    telemetry_path = vault_path / ".agentmesh" / "telemetry.json"
    if not telemetry_path.exists():
        initial_telemetry = {
            "schemaVersion": "1.0.0",
            "generatedAt": utc_now_iso(),
            "mode": "live",
            "vaultName": vault_path.name,
            "missions": [],
            "agents": agents,
            "sessions": [],
            "dailyTokens": [],
            "consoleLogs": [
                {
                    "id": "LOG-BOOT-1",
                    "timestamp": utc_now_iso()[11:19],
                    "direction": "system",
                    "fromAgent": "Bootstrap",
                    "toAgent": "Obsidian Cockpit",
                    "sessionId": "bootstrap",
                    "message": f"Discovered {sum(1 for a in agents if a['installed'])} installed local agent runtimes.",
                }
            ],
        }
        atomic_write_text(telemetry_path, json.dumps(initial_telemetry, indent=2) + "\n")
        created.append(str(telemetry_path))

    return created


def run_bootstrap(
    vault_path: Path,
    mode: str,
    home_dir: Optional[Path] = None,
    source_root: Optional[Path] = None,
    probe_versions: bool = True,
) -> Dict[str, Any]:
    src_root = source_root if source_root is not None else repo_root()
    skill_source = src_root / "skills" / SKILL_DIR_NAME / "SKILL.md"
    if not skill_source.exists():
        raise FileNotFoundError(f"Skill template missing at {skill_source}")

    backup_manifest_path = vault_path / ROLLBACK_MANIFEST_REL

    if mode == "rollback":
        return perform_rollback(backup_manifest_path)

    agents = discover_local_agents(home_dir=home_dir, probe_versions=probe_versions)
    installed_agents = [a for a in agents if a["installed"]]
    plan_skill_targets = [a["skillPath"] for a in installed_agents]

    report: Dict[str, Any] = {
        "mode": mode,
        "timestamp": utc_now_iso(),
        "platform": platform.system(),
        "vaultPath": str(vault_path),
        "detectedCount": len(installed_agents),
        "agents": agents,
        "plannedSkillInstalls": plan_skill_targets,
        "appliedSkillInstalls": [],
        "backups": [],
        "createdVaultFiles": [],
        "copiedPluginFiles": [],
        "communityPluginRegistration": None,
    }

    if mode == "dry-run":
        return report

    # Apply mode: non-destructive install with rollback manifest
    skill_content = skill_source.read_text(encoding="utf-8")
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    rollback_records: List[Dict[str, Any]] = []

    for agent in installed_agents:
        dest = Path(agent["skillPath"])
        backup_path: Optional[str] = None
        existed = dest.exists()
        if existed:
            bak = dest.with_name(f"SKILL.md.bak.{stamp}")
            shutil.copy2(dest, bak)
            backup_path = str(bak)
            report["backups"].append(backup_path)
        atomic_write_text(dest, skill_content)
        agent["skillInstalled"] = True
        report["appliedSkillInstalls"].append(str(dest))
        rollback_records.append(
            {
                "kind": "skill",
                "target": str(dest),
                "existedBefore": existed,
                "backupPath": backup_path,
            }
        )

    reg_info = atomic_register_community_plugin(vault_path, PLUGIN_ID)
    report["communityPluginRegistration"] = {
        "path": reg_info["path"],
        "pluginId": reg_info["pluginId"],
        "alreadyRegistered": reg_info["alreadyRegistered"],
    }
    rollback_records.append(
        {
            "kind": "community-plugins",
            "target": reg_info["path"],
            "existedBefore": reg_info["existedBefore"],
            "originalRaw": reg_info["originalRaw"],
        }
    )

    report["copiedPluginFiles"] = copy_plugin_artifacts(vault_path, src_root)
    report["createdVaultFiles"] = scaffold_vault_files(vault_path, agents)

    backup_payload = {
        "schemaVersion": "1.0.0",
        "createdAt": utc_now_iso(),
        "records": rollback_records,
    }
    atomic_write_text(backup_manifest_path, json.dumps(backup_payload, indent=2) + "\n")
    report["rollbackManifest"] = str(backup_manifest_path)
    return report


def perform_rollback(backup_manifest_path: Path) -> Dict[str, Any]:
    if not backup_manifest_path.exists():
        return {
            "mode": "rollback",
            "ok": False,
            "error": f"No rollback manifest found at {backup_manifest_path}",
            "restored": [],
            "removed": [],
        }

    payload = json.loads(backup_manifest_path.read_text(encoding="utf-8"))
    restored: List[str] = []
    removed: List[str] = []

    for rec in reversed(payload.get("records", [])):
        kind = rec.get("kind")
        target = Path(rec["target"])
        if kind == "skill":
            if rec.get("existedBefore") and rec.get("backupPath"):
                bak = Path(rec["backupPath"])
                if bak.exists():
                    shutil.copy2(bak, target)
                    bak.unlink()
                    restored.append(str(target))
            elif not rec.get("existedBefore") and target.exists():
                target.unlink()
                removed.append(str(target))
        elif kind == "community-plugins":
            if rec.get("existedBefore") and rec.get("originalRaw") is not None:
                atomic_write_text(target, rec["originalRaw"])
                restored.append(str(target))
            elif not rec.get("existedBefore") and target.exists():
                target.unlink()
                removed.append(str(target))

    return {
        "mode": "rollback",
        "ok": True,
        "restored": restored,
        "removed": removed,
    }


def main(argv: Optional[List[str]] = None) -> int:
    parser = argparse.ArgumentParser(
        description="AgentMesh cross-platform auto-discovery & Obsidian vault bootstrapper.",
    )
    parser.add_argument("--vault", required=True, help="Path to the target Obsidian vault directory.")
    mode_group = parser.add_mutually_exclusive_group()
    mode_group.add_argument("--dry-run", action="store_true", help="Preview discovery & planned installs without writing files (default).")
    mode_group.add_argument("--apply", action="store_true", help="Install skills, scaffold vault notes, copy plugin files, and register plugin.")
    mode_group.add_argument("--rollback", action="store_true", help="Revert skill installs and community-plugins.json from backup manifest.")
    parser.add_argument("--home-dir", help="Override user home directory (useful for isolated testing).")
    parser.add_argument("--no-version-probe", action="store_true", help="Skip spawning `--version` subprocesses.")
    parser.add_argument("--json", action="store_true", help="Print machine-readable JSON report.")
    args = parser.parse_args(argv)

    mode = "apply" if args.apply else ("rollback" if args.rollback else "dry-run")
    vault_path = Path(args.vault).expanduser().resolve()
    home_dir = Path(args.home_dir).expanduser().resolve() if args.home_dir else None

    result = run_bootstrap(
        vault_path=vault_path,
        mode=mode,
        home_dir=home_dir,
        probe_versions=not args.no_version_probe,
    )

    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        if mode == "rollback":
            print(f"[AgentMesh Rollback] ok={result.get('ok')} restored={len(result.get('restored', []))} removed={len(result.get('removed', []))}")
        else:
            print(f"[AgentMesh Bootstrap · {mode.upper()}] Vault: {vault_path}")
            print(f"Detected {result['detectedCount']} local agent(s):")
            for a in result["agents"]:
                mark = "OK" if a["installed"] else "--"
                print(f"  [{mark}] {a['name']:<14} cmd={a['cliCommand']:<12} skill={'yes' if a['skillInstalled'] else 'no'}")
            if mode == "apply":
                print(f"Installed skills: {len(result['appliedSkillInstalls'])} | Created vault files: {len(result['createdVaultFiles'])}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
