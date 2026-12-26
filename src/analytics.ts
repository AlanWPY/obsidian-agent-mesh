import type {
  DailyTokenRecord,
  DetectedAgent,
  HeatmapCell,
  HeatmapSummary,
  Mission,
  MissionProgressBreakdown,
  SessionEntry,
  TelemetryPayload,
} from "./types";

/**
 * Dynamically compute mission progress from both task completion and peer review verdicts.
 * - Completed task = 1.0 unit (0.85 if completed but not yet audited, 1.0 if completed + audited)
 * - Approved review = 1.0 unit (weighted at 25% of total mission score when reviews exist)
 */
export function computeMissionProgress(mission: Mission): MissionProgressBreakdown {
  const totalTasks = mission.tasks.length;
  const completedTasks = mission.tasks.filter((t) => t.completed).length;
  const totalReviews = mission.reviews.length;
  const approvedReviews = mission.reviews.filter((r) => r.verdict === "approved").length;

  if (mission.status === "completed" && totalTasks === 0) {
    return {
      percent: 100,
      completedTasks: 0,
      totalTasks: 0,
      approvedReviews,
      totalReviews,
      label: "Completed",
    };
  }

  let taskScore = 0;
  if (totalTasks > 0) {
    let earned = 0;
    for (const t of mission.tasks) {
      if (t.completed && t.audited) earned += 1.0;
      else if (t.completed) earned += 0.85;
    }
    taskScore = earned / totalTasks;
  }

  let reviewScore = 0;
  if (totalReviews > 0) {
    reviewScore = approvedReviews / totalReviews;
  }

  let rawPercent = 0;
  if (totalTasks > 0 && totalReviews > 0) {
    rawPercent = (taskScore * 0.75 + reviewScore * 0.25) * 100;
  } else if (totalTasks > 0) {
    rawPercent = taskScore * 100;
  } else if (totalReviews > 0) {
    rawPercent = reviewScore * 100;
  }

  const percent = Math.max(0, Math.min(100, Math.round(rawPercent)));
  const label = `${completedTasks}/${totalTasks} tasks · ${approvedReviews}/${totalReviews} reviews`;

  return {
    percent,
    completedTasks,
    totalTasks,
    approvedReviews,
    totalReviews,
    label,
  };
}

/**
 * Build a GitHub-style daily token heatmap matrix (13 weeks x 7 days) filtered optionally by agentId.
 */
export function buildTokenHeatmap(
  records: DailyTokenRecord[],
  agentFilter: string = "all",
): HeatmapSummary {
  const sorted = [...records].sort((a, b) => a.date.localeCompare(b.date));
  const values = sorted.map((rec) => {
    const tokens =
      agentFilter === "all"
        ? rec.totalTokens
        : Math.max(0, Number(rec.byAgent[agentFilter] ?? 0));
    return {
      date: rec.date,
      tokens,
      sessionsCount: tokens > 0 ? Math.max(1, rec.sessionsCount) : 0,
    };
  });

  const maxTokens = values.reduce((acc, v) => (v.tokens > acc ? v.tokens : acc), 0);
  let totalTokens = 0;
  let activeDays = 0;
  let peakDay: { date: string; tokens: number } | null = null;

  const cells: HeatmapCell[] = values.map((v, idx) => {
    totalTokens += v.tokens;
    if (v.tokens > 0) {
      activeDays += 1;
      if (!peakDay || v.tokens > peakDay.tokens) {
        peakDay = { date: v.date, tokens: v.tokens };
      }
    }

    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (v.tokens > 0 && maxTokens > 0) {
      const ratio = v.tokens / maxTokens;
      if (ratio >= 0.78) level = 4;
      else if (ratio >= 0.52) level = 3;
      else if (ratio >= 0.25) level = 2;
      else level = 1;
    }

    const dt = new Date(`${v.date}T00:00:00Z`);
    const weekday = Number.isNaN(dt.getTime()) ? idx % 7 : dt.getUTCDay();
    const weekIndex = Math.floor(idx / 7);

    return {
      date: v.date,
      tokens: v.tokens,
      level,
      sessionsCount: v.sessionsCount,
      weekday,
      weekIndex,
    };
  });

  // Compute current active streak from the latest date backwards
  let streakDays = 0;
  for (let i = values.length - 1; i >= 0; i--) {
    if (values[i].tokens > 0) streakDays += 1;
    else break;
  }

  const last14Days = values.slice(-14);

  return {
    cells,
    totalTokens,
    activeDays,
    peakDay,
    streakDays,
    maxTokens,
    last14Days,
  };
}

export function formatTokens(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(Math.round(count));
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return "0s";
  const hrs = Math.floor(seconds / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);
  if (hrs > 0) return `${hrs}h ${mins}m`;
  if (mins > 0) return `${mins}m ${String(secs).padStart(2, "0")}s`;
  return `${secs}s`;
}

/**
 * Route a cross-agent dispatch request to the right CLI bridge invocation arguments.
 */
export function buildSessionDispatchArgs(params: {
  agentId: string;
  sessionId: string;
  prompt: string;
}): string[] {
  const safeAgent = params.agentId.trim().toLowerCase();
  const safeSession = params.sessionId.trim();
  const safePrompt = params.prompt.trim();
  if (!safeAgent) throw new Error("agentId is required");
  if (!safeSession) throw new Error("sessionId is required");
  if (!safePrompt) throw new Error("prompt is required");
  return [
    "send",
    "--agent",
    safeAgent,
    "--session",
    safeSession,
    "--message",
    safePrompt,
    "--json",
  ];
}

/**
 * Parse and validate discovery output from `bootstrap_agent_mesh.py` or `agent_mesh_bridge.py`.
 */
export function parseDiscoveryAgents(raw: unknown): DetectedAgent[] {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw as Record<string, unknown>;
  const list = Array.isArray(obj.agents) ? obj.agents : Array.isArray(raw) ? raw : [];
  const parsed: DetectedAgent[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    const id = String(rec.id ?? "").trim();
    if (!id) continue;
    parsed.push({
      id,
      name: String(rec.name ?? id),
      cliCommand: String(rec.cliCommand ?? rec.cli_command ?? id),
      installed: Boolean(rec.installed),
      version: String(rec.version ?? "—"),
      binaryPath: String(rec.binaryPath ?? rec.binary_path ?? ""),
      skillInstalled: Boolean(rec.skillInstalled ?? rec.skill_installed),
      skillPath: String(rec.skillPath ?? rec.skill_path ?? ""),
      status: normalizeStatus(rec.status, Boolean(rec.installed)),
      resumableSessions: Number(rec.resumableSessions ?? rec.resumable_sessions ?? 0) || 0,
      totalTokens: Number(rec.totalTokens ?? rec.total_tokens ?? 0) || 0,
      capabilities: Array.isArray(rec.capabilities)
        ? rec.capabilities.map((c) => String(c))
        : [],
    });
  }
  return parsed;
}

function normalizeStatus(raw: unknown, installed: boolean): DetectedAgent["status"] {
  const val = String(raw ?? "").toLowerCase();
  if (val === "working" || val === "waiting" || val === "idle" || val === "offline" || val === "error") {
    return val;
  }
  return installed ? "idle" : "offline";
}

/**
 * Select the best idle collaborator for proactive Lead-agent delegation.
 */
export function selectCollaboratorForDelegation(
  mission: Mission,
  agents: DetectedAgent[],
  sessions: SessionEntry[],
): { agentId: string; sessionId: string; taskTitle: string } | null {
  const pendingTask = mission.tasks.find((t) => !t.completed || !t.audited);
  const candidateAgents = agents.filter(
    (a) => a.installed && a.id !== mission.leadAgentId,
  );
  if (candidateAgents.length === 0) return null;

  // Prefer collaborator already assigned to mission, then idle/waiting installed agents
  const preferred =
    candidateAgents.find((a) => mission.collaboratorIds.includes(a.id) && a.status !== "working") ??
    candidateAgents.find((a) => a.status === "idle" || a.status === "waiting") ??
    candidateAgents[0];

  const matchingSession =
    mission.assignments.find((asg) => asg.agentId === preferred.id)?.sessionId ??
    sessions.find((s) => s.agentId === preferred.id)?.sessionId ??
    `new-${preferred.id}-session`;

  const taskTitle = pendingTask
    ? pendingTask.title
    : `Independent verification pass for ${mission.title}`;

  return {
    agentId: preferred.id,
    sessionId: matchingSession,
    taskTitle,
  };
}

export function validateTelemetryPayload(raw: unknown): TelemetryPayload | null {
  if (!raw || typeof raw !== "object") return null;
  const data = raw as Record<string, unknown>;
  if (!Array.isArray(data.missions) || !Array.isArray(data.agents)) return null;
  return {
    schemaVersion: String(data.schemaVersion ?? "1.0.0"),
    generatedAt: String(data.generatedAt ?? new Date().toISOString()),
    mode: data.mode === "live" ? "live" : "demo",
    vaultName: String(data.vaultName ?? "Obsidian Vault"),
    missions: data.missions as Mission[],
    agents: parseDiscoveryAgents(data.agents),
    sessions: Array.isArray(data.sessions) ? (data.sessions as SessionEntry[]) : [],
    dailyTokens: Array.isArray(data.dailyTokens) ? (data.dailyTokens as DailyTokenRecord[]) : [],
    consoleLogs: Array.isArray(data.consoleLogs) ? (data.consoleLogs as TelemetryPayload["consoleLogs"]) : [],
  };
}
