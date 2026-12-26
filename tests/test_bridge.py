import json
import os
import sys
import tempfile
import time
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
BRIDGE_DIR = REPO_ROOT / "bridge"
if str(BRIDGE_DIR) not in sys.path:
    sys.path.insert(0, str(BRIDGE_DIR))

import bootstrap_agent_mesh as boot
import agent_mesh_bridge as bridge


class TestBootstrapAndBridge(unittest.TestCase):
    def setUp(self) -> None:
        self._tmp = tempfile.TemporaryDirectory()
        self.root = Path(self._tmp.name)
        self.fake_home = self.root / "home"
        self.fake_vault = self.root / "MyEngineeringVault"
        self.fake_home.mkdir(parents=True, exist_ok=True)
        self.fake_vault.mkdir(parents=True, exist_ok=True)

        # Simulate local Claude & Codex config directories and sample JSONL session logs
        (self.fake_home / ".claude" / "projects" / "auth-service").mkdir(parents=True)
        (self.fake_home / ".codex" / "sessions" / "2026" / "12" / "23").mkdir(parents=True)

        # Pre-existing custom skill file in Claude to test backup + rollback
        claude_skill = self.fake_home / ".claude" / "skills" / "agent-mesh-orchestrator" / "SKILL.md"
        claude_skill.parent.mkdir(parents=True, exist_ok=True)
        claude_skill.write_text("# Old Custom Skill Content\n", encoding="utf-8")

        # Write realistic Claude session JSONL
        claude_log = self.fake_home / ".claude" / "projects" / "auth-service" / "cld-1111.jsonl"
        claude_lines = [
            json.dumps({
                "sessionId": "cld-1111",
                "cwd": "/workspace/auth-service",
                "timestamp": "2026-12-23T10:15:00Z",
                "message": {"role": "user", "content": "Migrate OAuth2 flow to PKCE passkeys"},
            }),
            json.dumps({
                "sessionId": "cld-1111",
                "cwd": "/workspace/auth-service",
                "timestamp": "2026-12-23T10:16:30Z",
                "message": {
                    "role": "assistant",
                    "content": [{"type": "text", "text": "PKCE challenge schema drafted and 46 tests pass."}],
                    "usage": {"input_tokens": 12000, "output_tokens": 4500},
                },
            }),
        ]
        claude_log.write_text("\n".join(claude_lines) + "\n", encoding="utf-8")

        # Write realistic Codex session JSONL
        codex_log = self.fake_home / ".codex" / "sessions" / "2026" / "12" / "23" / "rollout-cdx-2222.jsonl"
        codex_lines = [
            json.dumps({
                "timestamp": "2026-12-23T11:00:00Z",
                "payload": {"type": "session_meta", "id": "cdx-2222", "cwd": "/workspace/graphql-gateway"},
            }),
            json.dumps({
                "timestamp": "2026-12-23T11:01:00Z",
                "payload": {"role": "user", "content": "Benchmark GraphQL dataloader batching"},
            }),
            json.dumps({
                "timestamp": "2026-12-23T11:02:15Z",
                "payload": {
                    "role": "assistant",
                    "content": "Dataloader batching reduced p95 latency by 38%.",
                    "usage": {"total_tokens": 28400},
                },
            }),
        ]
        codex_log.write_text("\n".join(codex_lines) + "\n", encoding="utf-8")
        self.codex_log = codex_log

        # Pre-existing community-plugins.json in vault
        obs_dir = self.fake_vault / ".obsidian"
        obs_dir.mkdir(parents=True, exist_ok=True)
        (obs_dir / "community-plugins.json").write_text(json.dumps(["dataview"], indent=2) + "\n", encoding="utf-8")

    def tearDown(self) -> None:
        self._tmp.cleanup()

    def test_bootstrap_dry_run_apply_and_rollback(self) -> None:
        # 1. Dry-run makes zero modifications
        dry = boot.run_bootstrap(
            vault_path=self.fake_vault,
            mode="dry-run",
            home_dir=self.fake_home,
            source_root=REPO_ROOT,
            probe_versions=False,
        )
        self.assertEqual(dry["mode"], "dry-run")
        self.assertGreaterEqual(dry["detectedCount"], 2)
        self.assertFalse((self.fake_vault / "AgentMesh" / "00_Mesh_Home.md").exists())

        # 2. Apply installs skills with backup, copies plugin files, registers plugin atomically, and scaffolds vault
        applied = boot.run_bootstrap(
            vault_path=self.fake_vault,
            mode="apply",
            home_dir=self.fake_home,
            source_root=REPO_ROOT,
            probe_versions=False,
        )
        self.assertEqual(applied["mode"], "apply")
        self.assertGreaterEqual(len(applied["appliedSkillInstalls"]), 2)
        self.assertEqual(len(applied["backups"]), 1)

        plugins_list = json.loads((self.fake_vault / ".obsidian" / "community-plugins.json").read_text(encoding="utf-8"))
        self.assertIn("dataview", plugins_list)
        self.assertIn("obsidian-agent-mesh", plugins_list)

        self.assertTrue((self.fake_vault / "AgentMesh" / "00_Mesh_Home.md").exists())
        self.assertTrue((self.fake_vault / "AgentMesh" / "TASKS.md").exists())
        self.assertTrue((self.fake_vault / "AgentMesh" / "BLACKBOARD.md").exists())
        self.assertTrue((self.fake_vault / ".obsidian" / "plugins" / "obsidian-agent-mesh" / "main.js").exists())

        # 3. Rollback restores original skill and community-plugins.json
        rb = boot.run_bootstrap(
            vault_path=self.fake_vault,
            mode="rollback",
            home_dir=self.fake_home,
            source_root=REPO_ROOT,
            probe_versions=False,
        )
        self.assertTrue(rb["ok"])
        claude_skill_text = (
            self.fake_home / ".claude" / "skills" / "agent-mesh-orchestrator" / "SKILL.md"
        ).read_text(encoding="utf-8")
        self.assertIn("Old Custom Skill Content", claude_skill_text)
        plugins_after = json.loads((self.fake_vault / ".obsidian" / "community-plugins.json").read_text(encoding="utf-8"))
        self.assertEqual(plugins_after, ["dataview"])

    def test_bridge_session_scan_locate_read_output(self) -> None:
        sessions = bridge.scan_all_sessions(home_dir=self.fake_home)
        self.assertEqual(len(sessions), 2)

        by_uuid = bridge.locate_sessions(sessions, session_id="cdx-2222")
        self.assertEqual(len(by_uuid), 1)
        self.assertEqual(by_uuid[0]["agentId"], "codex")

        by_cwd = bridge.locate_sessions(sessions, cwd="auth-service")
        self.assertEqual(len(by_cwd), 1)
        self.assertEqual(by_cwd[0]["sessionId"], "cld-1111")

        by_title = bridge.locate_sessions(sessions, title="dataloader")
        self.assertEqual(len(by_title), 1)
        self.assertEqual(by_title[0]["sessionId"], "cdx-2222")

        read_res = bridge.read_session_output("claude", "cld-1111", limit=2, home_dir=self.fake_home)
        self.assertTrue(read_res["ok"])
        self.assertIn("46 tests pass", read_res["latestReply"])

    def test_bridge_send_strategies_and_codex_active_writer_fallback(self) -> None:
        # Touch codex rollout to simulate active writer -> must fall back to `codex queue --thread`
        os.utime(self.codex_log, None)
        res_active = bridge.send_to_session(
            agent_id="codex",
            session_id="cdx-2222",
            message="Run stress test",
            home_dir=self.fake_home,
            dry_run=True,
        )
        self.assertTrue(res_active["ok"])
        self.assertTrue(res_active["activeWriterFallback"])
        self.assertEqual(res_active["strategy"], "codex-queue-fallback")
        self.assertEqual(res_active["command"][:3], ["codex", "queue", "--thread"])

        # Backdate codex rollout mtime -> should use `codex exec resume`
        old_time = time.time() - 600
        os.utime(self.codex_log, (old_time, old_time))
        res_idle = bridge.send_to_session(
            agent_id="codex",
            session_id="cdx-2222",
            message="Run stress test",
            home_dir=self.fake_home,
            dry_run=True,
        )
        self.assertFalse(res_idle["activeWriterFallback"])
        self.assertEqual(res_idle["strategy"], "codex-exec-resume")
        self.assertEqual(res_idle["command"][:3], ["codex", "exec", "resume"])

        # Claude strategy
        res_claude = bridge.send_to_session(
            agent_id="claude",
            session_id="cld-1111",
            message="Review PR",
            home_dir=self.fake_home,
            dry_run=True,
        )
        self.assertEqual(res_claude["strategy"], "claude-resume-json")
        self.assertIn("--output-format", res_claude["command"])

    def test_orchestrate_and_collect_telemetry(self) -> None:
        tasks_dir = self.fake_vault / "AgentMesh"
        tasks_dir.mkdir(parents=True, exist_ok=True)
        (tasks_dir / "TASKS.md").write_text(
            "# Tasks\n\n"
            "## MSN-100 · Auth Service Migration\n"
            "- [x] Implement PKCE middleware @claude [audited]\n"
            "- [x] Add Redis Lua rotation lock @codex\n"
            "- [ ] Run replay attack suite @claude\n",
            encoding="utf-8",
        )

        orch = bridge.run_proactive_orchestration(
            vault_path=self.fake_vault,
            home_dir=self.fake_home,
            dispatch=False,
        )
        self.assertTrue(orch["ok"])
        self.assertEqual(orch["pendingCount"], 2)
        actions = {r["action"] for r in orch["recommendations"]}
        self.assertEqual(actions, {"peer-audit", "execute-subtask"})

        tel = bridge.collect_telemetry(
            vault_path=self.fake_vault,
            home_dir=self.fake_home,
            write_file=True,
        )
        self.assertEqual(tel["mode"], "live")
        self.assertEqual(len(tel["sessions"]), 2)
        self.assertEqual(len(tel["missions"]), 1)
        self.assertTrue((self.fake_vault / ".agentmesh" / "telemetry.json").exists())
        self.assertGreater(sum(d["totalTokens"] for d in tel["dailyTokens"]), 40000)


if __name__ == "__main__":
    unittest.main()
