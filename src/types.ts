export type AgentStatus = "working" | "waiting" | "idle" | "offline" | "error";

export type MissionStatus = "active" | "review" | "blocked" | "completed" | "queued";

export interface AgentAssignment {
  agentId: string;
  agentName: string;
  role: "lead" | "collaborator" | "reviewer" | "verifier";
  status: AgentStatus;
  currentTask: string;
  goal: string;
  sessionId: string;
  runtimeSeconds: number;
  tokensUsed: number;
  latestOutput: string;
  updatedAt: string;
}

export interface MissionTaskItem {
  id: string;
  title: string;
  ownerAgentId: string;
  completed: boolean;
  audited: boolean;
}

export interface MissionReviewItem {
  id: string;
  reviewerAgentId: string;
  verdict: "approved" | "changes_requested" | "pending";
  notePath: string;
  summary: string;
}

export interface Mission {
  id: string;
  title: string;
  category: string;
  summary: string;
  status: MissionStatus;
  priority: "P0" | "P1" | "P2";
  leadAgentId: string;
  collaboratorIds: string[];
  tasks: MissionTaskItem[];
  reviews: MissionReviewItem[];
  assignments: AgentAssignment[];
  reviewNotePath: string;
  updatedAt: string;
  totalTokens: number;
}

export interface DetectedAgent {
  id: string;
  name: string;
  cliCommand: string;
  installed: boolean;
  version: string;
  binaryPath: string;
  skillInstalled: boolean;
  skillPath: string;
  status: AgentStatus;
  resumableSessions: number;
  totalTokens: number;
  capabilities: string[];
}

export interface SessionEntry {
  sessionId: string;
  agentId: string;
  agentName: string;
  title: string;
  cwd: string;
  status: AgentStatus;
  lastActive: string;
  tokensUsed: number;
  messageCount: number;
  latestSnippet: string;
}

export interface DailyTokenRecord {
  date: string; // YYYY-MM-DD
  totalTokens: number;
  byAgent: Record<string, number>;
  sessionsCount: number;
}

export interface ConsoleLogEntry {
  id: string;
  timestamp: string;
  direction: "dispatch" | "response" | "orchestrate" | "system";
  fromAgent: string;
  toAgent: string;
  sessionId: string;
  missionId?: string;
  message: string;
  tokensDelta?: number;
}

export interface TelemetryPayload {
  schemaVersion: string;
  generatedAt: string;
  mode: "live" | "demo";
  vaultName: string;
  missions: Mission[];
  agents: DetectedAgent[];
  sessions: SessionEntry[];
  dailyTokens: DailyTokenRecord[];
  consoleLogs: ConsoleLogEntry[];
}

export interface AgentMeshSettings {
  telemetryPath: string;
  commandQueuePath: string;
  bridgeScriptPath: string;
  bootstrapScriptPath: string;
  pythonExecutable: string;
  autoRefreshSeconds: number;
  proactiveDelegation: boolean;
  defaultTab: "missions" | "fleet" | "calendar" | "console";
}

export interface QueuedBridgeCommand {
  id: string;
  createdAt: string;
  source: "mobile" | "desktop";
  action: "bootstrap" | "discover" | "read-output" | "send" | "orchestrate" | "collect-telemetry";
  args: Record<string, string>;
  status: "queued" | "executed" | "failed";
}

export interface MissionProgressBreakdown {
  percent: number;
  completedTasks: number;
  totalTasks: number;
  approvedReviews: number;
  totalReviews: number;
  label: string;
}

export interface HeatmapCell {
  date: string;
  tokens: number;
  level: 0 | 1 | 2 | 3 | 4;
  sessionsCount: number;
  weekday: number;
  weekIndex: number;
}

export interface HeatmapSummary {
  cells: HeatmapCell[];
  totalTokens: number;
  activeDays: number;
  peakDay: { date: string; tokens: number } | null;
  streakDays: number;
  maxTokens: number;
  last14Days: Array<{ date: string; tokens: number; sessionsCount: number }>;
}
