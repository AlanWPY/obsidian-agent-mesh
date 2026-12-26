/* AgentMesh — Multi-Agent Orchestrator for Obsidian | Offline-first (isDesktopOnly: false) */
"use strict";
(function () {
  const __modules = {
  "src/main.ts": function(require, module, exports, __req) {
const { Notice, Plugin } = require("obsidian");
const { validateTelemetryPayload } = __req("src/analytics.ts");
const { LocalBridgeClient } = __req("src/bridge-client.ts");
const { applySidebarCalendarTint } = __req("src/calendar-tinter.ts");
const { createDemoTelemetry } = __req("src/mock-data.ts");
const { AgentMeshSettingTab, DEFAULT_SETTINGS } = __req("src/settings.ts");
const { AGENT_MESH_VIEW_TYPE, AgentMeshCockpitView } = __req("src/views/cockpit-view.ts");
const { renderBoardCodeblock, renderCalendarCodeblock } = __req("src/views/codeblocks.ts");
class AgentMeshPlugin extends Plugin {
  settings                   ;
  bridge                   ;
  telemetry                  ;
          refreshTimerId               ;
          calendarObserver                         ;

  constructor(app               , manifest                    ) {
    super(app, manifest);
    this.settings = { ...DEFAULT_SETTINGS };
    this.telemetry = createDemoTelemetry();
    this.bridge = new LocalBridgeClient(app, this.settings);
    this.refreshTimerId = null;
    this.calendarObserver = null;
  }

  async onload()                {
    await this.loadSettings();
    this.bridge = new LocalBridgeClient(this.app, this.settings);
    await this.reloadTelemetry();

    this.registerView(
      AGENT_MESH_VIEW_TYPE,
      (leaf) => new AgentMeshCockpitView(leaf, this),
    );

    this.addRibbonIcon("network", "Open AgentMesh Cockpit", () => {
      void this.activateCockpitView();
    });

    this.addCommand({
      id: "open-agent-mesh-cockpit",
      name: "Open Mission Control Cockpit",
      callback: () => {
        void this.activateCockpitView("missions");
      },
    });

    this.addCommand({
      id: "open-agent-mesh-calendar",
      name: "Open Token Heatmap Calendar",
      callback: () => {
        void this.activateCockpitView("calendar");
      },
    });

    this.addCommand({
      id: "scan-configure-local-agents",
      name: "Scan & Configure Local Agents (Auto-Discovery)",
      callback: async () => {
        const res = await this.bridge.runBootstrapApply();
        new Notice(
          res.ok
            ? `AgentMesh discovery complete (${res.mode}).`
            : `AgentMesh discovery failed: ${res.stderr}`,
        );
        await this.reloadTelemetry();
        await this.refreshAllViews();
      },
    });

    this.registerMarkdownCodeBlockProcessor("agent-mesh-board", (source, el) => {
      renderBoardCodeblock(el, source, this.telemetry, () => {
        void this.activateCockpitView("missions");
      });
    });

    this.registerMarkdownCodeBlockProcessor("agent-mesh-calendar", (source, el) => {
      renderCalendarCodeblock(el, source, this.telemetry);
    });

    this.addSettingTab(new AgentMeshSettingTab(this.app, this));
    this.setupAutoRefresh();
    this.setupCalendarSidebarTinter();
  }

  onunload()       {
    if (this.refreshTimerId !== null) {
      globalThis.clearInterval(this.refreshTimerId);
      this.refreshTimerId = null;
    }
    if (this.calendarObserver) {
      this.calendarObserver.disconnect();
      this.calendarObserver = null;
    }
  }

  async loadSettings()                {
    const saved = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
  }

  async saveSettings()                {
    await this.saveData(this.settings);
    this.bridge = new LocalBridgeClient(this.app, this.settings);
    this.setupAutoRefresh();
  }

  getTelemetry()                   {
    return this.telemetry;
  }

  appendConsoleLog(entry                                         )       {
    this.telemetry.consoleLogs = [entry, ...this.telemetry.consoleLogs].slice(0, 60);
  }

  async reloadTelemetry()                            {
    try {
      const adapter = this.app.vault.adapter;
      if (await adapter.exists(this.settings.telemetryPath)) {
        const raw = await adapter.read(this.settings.telemetryPath);
        const parsed = validateTelemetryPayload(JSON.parse(raw));
        if (parsed) {
          this.telemetry = parsed;
          return this.telemetry;
        }
      }
    } catch {
      // Fall back gracefully to generic demo telemetry if file is missing or malformed
    }
    this.telemetry = createDemoTelemetry();
    return this.telemetry;
  }

  async refreshAllViews()                {
    const leaves = this.app.workspace.getLeavesOfType(AGENT_MESH_VIEW_TYPE);
    for (const leaf of leaves) {
      const view = leaf.view                                      ;
      if (typeof view?.render === "function") {
        view.render();
      }
    }
    applySidebarCalendarTint(this.telemetry.dailyTokens);
  }

          setupCalendarSidebarTinter()       {
    applySidebarCalendarTint(this.telemetry.dailyTokens);
    if (typeof MutationObserver === "undefined" || typeof document === "undefined" || !document.body) {
      return;
    }
    let scheduled = false;
    this.calendarObserver = new MutationObserver(() => {
      if (scheduled) return;
      scheduled = true;
      globalThis.setTimeout(() => {
        scheduled = false;
        applySidebarCalendarTint(this.telemetry.dailyTokens);
      }, 250);
    });
    this.calendarObserver.observe(document.body, { childList: true, subtree: true });
  }

  async activateCockpitView(
    tab                                                ,
  )                {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(AGENT_MESH_VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf(true);
      await leaf.setViewState({ type: AGENT_MESH_VIEW_TYPE, active: true });
    }
    workspace.revealLeaf(leaf);
    if (tab) {
      const view = leaf.view                                   ;
      if (typeof view?.setTab === "function") {
        view.setTab(tab);
      }
    }
  }

          setupAutoRefresh()       {
    if (this.refreshTimerId !== null) {
      globalThis.clearInterval(this.refreshTimerId);
      this.refreshTimerId = null;
    }
    if (this.settings.autoRefreshSeconds > 0) {
      const intervalMs = this.settings.autoRefreshSeconds * 1000;
      const timer = globalThis.setInterval(() => {
        void this.reloadTelemetry().then(() => this.refreshAllViews());
      }, intervalMs);
      this.refreshTimerId = Number(timer);
      if (typeof this.registerInterval === "function") {
        this.registerInterval(this.refreshTimerId);
      }
    }
  }
}

exports["default"] = AgentMeshPlugin;

  },
  "src/analytics.ts": function(require, module, exports, __req) {
             
                   
                
              
                 
          
                           
               
                   
                 

/**
 * Dynamically compute mission progress from both task completion and peer review verdicts.
 * - Completed task = 1.0 unit (0.85 if completed but not yet audited, 1.0 if completed + audited)
 * - Approved review = 1.0 unit (weighted at 25% of total mission score when reviews exist)
 */
function computeMissionProgress(mission         )                           {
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
function buildTokenHeatmap(
  records                    ,
  agentFilter         = "all",
)                 {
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
  let peakDay                                          = null;

  const cells                = values.map((v, idx) => {
    totalTokens += v.tokens;
    if (v.tokens > 0) {
      activeDays += 1;
      if (!peakDay || v.tokens > peakDay.tokens) {
        peakDay = { date: v.date, tokens: v.tokens };
      }
    }

    let level                    = 0;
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
function formatTokens(count        )         {
  if (!Number.isFinite(count) || count <= 0) return "0";
  if (count >= 1_000_000) return `${(count / 1_000_000).toFixed(2)}M`;
  if (count >= 1_000) return `${(count / 1_000).toFixed(1)}K`;
  return String(Math.round(count));
}
function formatDuration(seconds        )         {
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
function buildSessionDispatchArgs(params   
                  
                    
                 
 )           {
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
function parseDiscoveryAgents(raw         )                  {
  if (!raw || typeof raw !== "object") return [];
  const obj = raw                           ;
  const list = Array.isArray(obj.agents) ? obj.agents : Array.isArray(raw) ? raw : [];
  const parsed                  = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const rec = item                           ;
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

function normalizeStatus(raw         , installed         )                          {
  const val = String(raw ?? "").toLowerCase();
  if (val === "working" || val === "waiting" || val === "idle" || val === "offline" || val === "error") {
    return val;
  }
  return installed ? "idle" : "offline";
}

/**
 * Select the best idle collaborator for proactive Lead-agent delegation.
 */
function selectCollaboratorForDelegation(
  mission         ,
  agents                 ,
  sessions                ,
)                                                                   {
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
function validateTelemetryPayload(raw         )                          {
  if (!raw || typeof raw !== "object") return null;
  const data = raw                           ;
  if (!Array.isArray(data.missions) || !Array.isArray(data.agents)) return null;
  return {
    schemaVersion: String(data.schemaVersion ?? "1.0.0"),
    generatedAt: String(data.generatedAt ?? new Date().toISOString()),
    mode: data.mode === "live" ? "live" : "demo",
    vaultName: String(data.vaultName ?? "Obsidian Vault"),
    missions: data.missions             ,
    agents: parseDiscoveryAgents(data.agents),
    sessions: Array.isArray(data.sessions) ? (data.sessions                  ) : [],
    dailyTokens: Array.isArray(data.dailyTokens) ? (data.dailyTokens                      ) : [],
    consoleLogs: Array.isArray(data.consoleLogs) ? (data.consoleLogs                                   ) : [],
  };
}

exports["computeMissionProgress"] = computeMissionProgress;
exports["buildTokenHeatmap"] = buildTokenHeatmap;
exports["formatTokens"] = formatTokens;
exports["formatDuration"] = formatDuration;
exports["buildSessionDispatchArgs"] = buildSessionDispatchArgs;
exports["parseDiscoveryAgents"] = parseDiscoveryAgents;
exports["selectCollaboratorForDelegation"] = selectCollaboratorForDelegation;
exports["validateTelemetryPayload"] = validateTelemetryPayload;

  },
  "src/bridge-client.ts": function(require, module, exports, __req) {
const { Platform } = require("obsidian");
                                    
                                                                      

                                   
              
                                         
                 
                 
                   
                   
 

/**
 * Safely resolve a Node built-in module ONLY on Obsidian Desktop without using
 * static `require("child_process")` literals that fail mobile static audits.
 */
function resolveDesktopNodeModule(moduleName        )                                 {
  if (!Platform || !Platform.isDesktopApp) return null;
  try {
    const g = globalThis                
                                                        
                                                                     
     ;
    const loader = g.window?.require ?? g.require;
    if (typeof loader !== "function") return null;
    return loader(moduleName);
  } catch {
    return null;
  }
}
class LocalBridgeClient {
  app     ;
  settings                   ;

  constructor(app     , settings                   ) {
    this.app = app;
    this.settings = settings;
  }

  isDesktopBridgeAvailable()          {
    return Boolean(Platform?.isDesktopApp && resolveDesktopNodeModule("child_process"));
  }

          getVaultBasePath()                {
    const adapter = this.app.vault.adapter                                             ;
    if (typeof adapter.getBasePath === "function") {
      return adapter.getBasePath();
    }
    return null;
  }

  async runBootstrapApply()                            {
    const vaultPath = this.getVaultBasePath() ?? ".";
    return this.executeOrQueue(
      "bootstrap",
      this.settings.bootstrapScriptPath,
      ["--vault", vaultPath, "--apply", "--json"],
      { vault: vaultPath, mode: "apply" },
    );
  }

  async runBridgeCommand(
    action                               ,
    cliArgs          ,
    queueArgs                        ,
  )                            {
    return this.executeOrQueue(action, this.settings.bridgeScriptPath, cliArgs, queueArgs);
  }

          async executeOrQueue(
    action                               ,
    scriptRelativePath        ,
    cliArgs          ,
    queueArgs                        ,
  )                            {
    const cp = resolveDesktopNodeModule("child_process")     
                  
                     
                       
                                         
                                                                        
                
            ;
    const nodePath = resolveDesktopNodeModule("path")     
                                          
                                               
            ;

    const vaultBase = this.getVaultBasePath();

    if (!cp?.execFile || !vaultBase) {
      const queued = await this.enqueueMobileCommand(action, queueArgs);
      return {
        ok: true,
        mode: "mobile-queued",
        stdout: `Queued "${action}" (${queued.id}) to ${this.settings.commandQueuePath} for desktop bridge execution.`,
        stderr: "",
        queueId: queued.id,
      };
    }

    const scriptPath =
      nodePath?.isAbsolute && nodePath.isAbsolute(scriptRelativePath)
        ? scriptRelativePath
        : nodePath?.resolve
          ? nodePath.resolve(vaultBase, scriptRelativePath)
          : scriptRelativePath;

    const pythonBin = this.settings.pythonExecutable || "python";

    return await new Promise                  ((resolve) => {
      cp.execFile (
        pythonBin,
        [scriptPath, ...cliArgs],
        { cwd: vaultBase, timeout: 45_000, maxBuffer: 4 * 1024 * 1024 },
        (err, stdout, stderr) => {
          let parsed          = undefined;
          const trimmed = String(stdout ?? "").trim();
          if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
            try {
              parsed = JSON.parse(trimmed);
            } catch {
              parsed = undefined;
            }
          }
          resolve({
            ok: !err,
            mode: "desktop-live",
            stdout: trimmed,
            stderr: String(stderr ?? (err ? err.message : "")),
            parsed,
          });
        },
      );
    });
  }

  async enqueueMobileCommand(
    action                               ,
    args                        ,
  )                               {
    const adapter = this.app.vault.adapter;
    const queuePath = this.settings.commandQueuePath;
    const folder = queuePath.includes("/") ? queuePath.slice(0, queuePath.lastIndexOf("/")) : "";
    if (folder && !(await adapter.exists(folder))) {
      await adapter.mkdir(folder);
    }

    let existing                        = [];
    if (await adapter.exists(queuePath)) {
      try {
        const raw = await adapter.read(queuePath);
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed                         ;
      } catch {
        existing = [];
      }
    }

    const entry                      = {
      id: `CMD-${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
      source: Platform?.isDesktopApp ? "desktop" : "mobile",
      action,
      args,
      status: "queued",
    };
    existing.push(entry);
    await adapter.write(queuePath, JSON.stringify(existing, null, 2));
    return entry;
  }
}

exports["LocalBridgeClient"] = LocalBridgeClient;

  },
  "src/calendar-tinter.ts": function(require, module, exports, __req) {
const { buildTokenHeatmap, formatTokens } = __req("src/analytics.ts");
                                                

const MONTH_MAP                         = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};
function parseSidebarMonthHeader(text        )                                         {
  const t = text.trim();
  const zh = t.match(/(20\d{2})\s*年\s*(\d{1,2})\s*月/);
  if (zh) return { year: Number(zh[1]), month: Number(zh[2]) };

  const en1 = t.match(/([A-Za-z]+)\s+(20\d{2})/);
  if (en1) {
    const m = MONTH_MAP[en1[1].toLowerCase()];
    if (m) return { year: Number(en1[2]), month: m };
  }
  const en2 = t.match(/(20\d{2})\s+([A-Za-z]+)/);
  if (en2) {
    const m = MONTH_MAP[en2[2].toLowerCase()];
    if (m) return { year: Number(en2[1]), month: m };
  }
  const iso = t.match(/(20\d{2})[-/.](\d{1,2})/);
  if (iso) return { year: Number(iso[1]), month: Number(iso[2]) };
  return null;
}

function toYmd(year        , month        , day        )         {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Progressively enhances Obsidian's popular `calendar` / `calendar-beta` sidebar plugin
 * by tinting each day cell in GitHub-style intensity levels based on multi-agent daily tokens.
 */
function applySidebarCalendarTint(records                    )         {
  if (typeof document === "undefined") return 0;
  const containers = Array.from(
    document.querySelectorAll             ('#calendar-container, .workspace-leaf-content[data-type="calendar"]'),
  );
  if (containers.length === 0) return 0;

  const summary = buildTokenHeatmap(records, "all");
  const byDate = new Map(summary.cells.map((c) => [c.date, c]));
  let tinted = 0;

  for (const root of containers) {
    const titleEl = root.querySelector             (".title, .month, .year, h2, h3");
    const ym = titleEl ? parseSidebarMonthHeader(titleEl.textContent || "") : null;
    if (!ym) continue;

    const days = Array.from(root.querySelectorAll             (".day"));
    for (const dayEl of days) {
      dayEl.classList.remove(
        "am-cal-tinted",
        "am-cal-lvl-1",
        "am-cal-lvl-2",
        "am-cal-lvl-3",
        "am-cal-lvl-4",
      );
      if (dayEl.classList.contains("adjacent-month")) continue;
      const dayNum = Number((dayEl.textContent || "").trim());
      if (!Number.isInteger(dayNum) || dayNum < 1 || dayNum > 31) continue;

      const iso = toYmd(ym.year, ym.month, dayNum);
      const cell = byDate.get(iso);
      if (!cell || cell.level <= 0) continue;

      dayEl.classList.add("am-cal-tinted", `am-cal-lvl-${cell.level}`);
      dayEl.setAttribute(
        "title",
        `${iso} · AgentMesh Tokens: ${formatTokens(cell.tokens)} (${cell.sessionsCount} sessions)`,
      );
      tinted += 1;
    }
  }
  return tinted;
}

exports["parseSidebarMonthHeader"] = parseSidebarMonthHeader;
exports["applySidebarCalendarTint"] = applySidebarCalendarTint;

  },
  "src/mock-data.ts": function(require, module, exports, __req) {
                                                                  

function buildDemoCalendar()                     {
  // Deterministic 91-day software engineering demo series ending 2026-12-23
  const anchor = new Date("2026-12-23T00:00:00Z");
  const records                     = [];
  for (let i = 90; i >= 0; i--) {
    const d = new Date(anchor.getTime() - i * 86400000);
    const iso = d.toISOString().slice(0, 10);
    const dayOfWeek = d.getUTCDay();
    const seed = (i * 37 + 19) % 100;
    const isWeekend = dayOfWeek === 0 || dayOfWeek === 6;

    if (isWeekend && seed < 48) {
      records.push({
        date: iso,
        totalTokens: 0,
        byAgent: { claude: 0, codex: 0, gemini: 0, aider: 0 },
        sessionsCount: 0,
      });
      continue;
    }

    const boost = i < 14 ? 1.35 : 1.0;
    const claude = Math.round(((seed * 1850 + 42000) * boost) / (isWeekend ? 2.2 : 1));
    const codex = Math.round((((seed * 1490 + 36000) % 165000 + 28000) * boost) / (isWeekend ? 2.4 : 1));
    const gemini = Math.round((((seed * 980 + 18000) % 110000 + 15000) * boost) / (isWeekend ? 2.6 : 1));
    const aider = Math.round((((seed * 610 + 9500) % 62000 + 6000) * boost) / (isWeekend ? 3.0 : 1));
    const totalTokens = claude + codex + gemini + aider;
    const sessionsCount = Math.max(1, Math.min(18, Math.round(totalTokens / 34000)));

    records.push({
      date: iso,
      totalTokens,
      byAgent: { claude, codex, gemini, aider },
      sessionsCount,
    });
  }
  return records;
}
function createDemoTelemetry()                   {
  return {
    schemaVersion: "1.0.0",
    generatedAt: "2026-12-23T14:35:00Z",
    mode: "demo",
    vaultName: "Engineering-Workspace",
    missions: [
      {
        id: "MSN-001",
        title: "OAuth2 + Passkey Auth Migration",
        category: "Platform Security",
        summary: "Migrate legacy JWT cookie sessions to WebAuthn passkeys and PKCE OAuth2 without breaking active mobile refresh tokens.",
        status: "active",
        priority: "P0",
        leadAgentId: "claude",
        collaboratorIds: ["codex", "gemini"],
        reviewNotePath: "AgentMesh/REVIEWS/REV-MSN-001-auth-migration.md",
        updatedAt: "2026-12-23T14:34:12Z",
        totalTokens: 284600,
        tasks: [
          { id: "T-101", title: "Draft WebAuthn challenge & attestation schema", ownerAgentId: "claude", completed: true, audited: true },
          { id: "T-102", title: "Implement PKCE token rotation middleware", ownerAgentId: "codex", completed: true, audited: true },
          { id: "T-103", title: "Dual-write session store & rollback toggle", ownerAgentId: "codex", completed: true, audited: false },
          { id: "T-104", title: "Security red-team audit on replay protection", ownerAgentId: "gemini", completed: false, audited: false },
          { id: "T-105", title: "Run integration suite across iOS & web clients", ownerAgentId: "claude", completed: false, audited: false },
        ],
        reviews: [
          {
            id: "R-101",
            reviewerAgentId: "gemini",
            verdict: "approved",
            notePath: "AgentMesh/REVIEWS/REV-MSN-001-auth-migration.md",
            summary: "PKCE verifier entropy and clock-skew window verified against RFC 7636.",
          },
          {
            id: "R-102",
            reviewerAgentId: "codex",
            verdict: "pending",
            notePath: "AgentMesh/REVIEWS/REV-MSN-001-auth-migration.md",
            summary: "Awaiting final replay-nonce TTL stress test.",
          },
        ],
        assignments: [
          {
            agentId: "claude",
            agentName: "Claude Code",
            role: "lead",
            status: "working",
            currentTask: "Coordinating dual-write migration & mobile client integration tests",
            goal: "Zero-downtime cutover with 100% backward compatibility for v4.x mobile refresh tokens",
            sessionId: "cld-9b42e108-7a1f",
            runtimeSeconds: 862,
            tokensUsed: 124800,
            latestOutput: "Delegated replay-nonce stress audit to Gemini CLI (session gem-3f91c204). Migration adapter passes 46/46 unit assertions; awaiting security sign-off before toggling canary flag.",
            updatedAt: "2026-12-23T14:34:12Z",
          },
          {
            agentId: "codex",
            agentName: "Codex CLI",
            role: "collaborator",
            status: "working",
            currentTask: "Hardening PKCE refresh-token rotation & Redis Lua lock",
            goal: "Eliminate concurrent refresh race conditions under 500 req/s burst load",
            sessionId: "cdx-019a7e44-2c8b",
            runtimeSeconds: 615,
            tokensUsed: 98400,
            latestOutput: "Updated `auth/pkce_store.ts` with atomic compare-and-swap rotation. Benchmark shows p99 latency 4.1ms with 0 double-spend tokens across 10k concurrent replays.",
            updatedAt: "2026-12-23T14:33:48Z",
          },
          {
            agentId: "gemini",
            agentName: "Gemini CLI",
            role: "reviewer",
            status: "waiting",
            currentTask: "Independent red-team audit of WebAuthn origin binding & CSRF gates",
            goal: "Verify zero origin-confusion or downgrade vectors across RP ID subdomains",
            sessionId: "gem-3f91c204-8d0e",
            runtimeSeconds: 418,
            tokensUsed: 61400,
            latestOutput: "Flagged missing `rpId` strict-match assertion when `X-Forwarded-Host` is present. Patch suggestion written to `REV-MSN-001-auth-migration.md`.",
            updatedAt: "2026-12-23T14:32:55Z",
          },
        ],
      },
      {
        id: "MSN-002",
        title: "GraphQL Federation Gateway v2",
        category: "Core Architecture",
        summary: "Split monolithic GraphQL schema into Billing, Catalog, and Identity subgraphs with automated query-plan regression gates.",
        status: "review",
        priority: "P1",
        leadAgentId: "codex",
        collaboratorIds: ["claude", "aider"],
        reviewNotePath: "AgentMesh/REVIEWS/REV-MSN-002-graphql-gateway.md",
        updatedAt: "2026-12-23T14:28:04Z",
        totalTokens: 218900,
        tasks: [
          { id: "T-201", title: "Extract Catalog & Inventory subgraph SDL", ownerAgentId: "codex", completed: true, audited: true },
          { id: "T-202", title: "Wire Apollo Router supergraph composition CI", ownerAgentId: "aider", completed: true, audited: true },
          { id: "T-203", title: "Benchmark N+1 dataloader batching on top 20 queries", ownerAgentId: "codex", completed: true, audited: true },
          { id: "T-204", title: "Cross-review error masking & tracing headers", ownerAgentId: "claude", completed: true, audited: false },
        ],
        reviews: [
          {
            id: "R-201",
            reviewerAgentId: "claude",
            verdict: "approved",
            notePath: "AgentMesh/REVIEWS/REV-MSN-002-graphql-gateway.md",
            summary: "Supergraph composition clean; p95 latency reduced by 38% after dataloader batching.",
          },
          {
            id: "R-202",
            reviewerAgentId: "aider",
            verdict: "approved",
            notePath: "AgentMesh/REVIEWS/REV-MSN-002-graphql-gateway.md",
            summary: "CI contract tests verified on all 3 subgraphs.",
          },
        ],
        assignments: [
          {
            agentId: "codex",
            agentName: "Codex CLI",
            role: "lead",
            status: "waiting",
            currentTask: "Finalizing supergraph release checklist & canary rollout plan",
            goal: "Cut gateway p95 query latency below 85ms with zero breaking schema changes",
            sessionId: "cdx-019a7d10-9f31",
            runtimeSeconds: 1120,
            tokensUsed: 114200,
            latestOutput: "All 3 subgraph contracts pass compatibility checks. Waiting for final human approval to merge PR #482.",
            updatedAt: "2026-12-23T14:28:04Z",
          },
          {
            agentId: "claude",
            agentName: "Claude Code",
            role: "reviewer",
            status: "idle",
            currentTask: "Auditing OpenTelemetry trace propagation across subgraph hops",
            goal: "Ensure W3C traceparent headers survive retries and partial errors",
            sessionId: "cld-5c11a840-4b2d",
            runtimeSeconds: 505,
            tokensUsed: 68900,
            latestOutput: "Approved tracing middleware after confirming `traceparent` propagation on 502 fallback responses.",
            updatedAt: "2026-12-23T14:21:18Z",
          },
          {
            agentId: "aider",
            agentName: "Aider",
            role: "collaborator",
            status: "idle",
            currentTask: "Generating GitHub Actions composition diff comments",
            goal: "Post readable breaking-change diffs on every schema PR",
            sessionId: "aid-7721b04e-1a9c",
            runtimeSeconds: 340,
            tokensUsed: 35800,
            latestOutput: "Added `.github/workflows/supergraph-check.yml` and validated locally with 0 warnings.",
            updatedAt: "2026-12-23T14:16:02Z",
          },
        ],
      },
      {
        id: "MSN-003",
        title: "Automated E2E Visual Regression",
        category: "Quality Engineering",
        summary: "Build deterministic Playwright visual diff suite covering 24 checkout & dashboard flows with flaky-test quarantine.",
        status: "active",
        priority: "P2",
        leadAgentId: "gemini",
        collaboratorIds: ["aider", "codex"],
        reviewNotePath: "AgentMesh/REVIEWS/REV-MSN-003-e2e-visual.md",
        updatedAt: "2026-12-23T14:30:40Z",
        totalTokens: 142300,
        tasks: [
          { id: "T-301", title: "Seed deterministic fixtures & freeze clock helper", ownerAgentId: "gemini", completed: true, audited: true },
          { id: "T-302", title: "Capture baseline snapshots for 12 dashboard routes", ownerAgentId: "aider", completed: true, audited: false },
          { id: "T-303", title: "Add pixel-threshold diff reporter & artifact uploader", ownerAgentId: "codex", completed: false, audited: false },
          { id: "T-304", title: "Verify zero flake across 5 consecutive CI runs", ownerAgentId: "gemini", completed: false, audited: false },
        ],
        reviews: [
          {
            id: "R-301",
            reviewerAgentId: "codex",
            verdict: "pending",
            notePath: "AgentMesh/REVIEWS/REV-MSN-003-e2e-visual.md",
            summary: "Reviewing font-rendering determinism between Linux CI and macOS runners.",
          },
        ],
        assignments: [
          {
            agentId: "gemini",
            agentName: "Gemini CLI",
            role: "lead",
            status: "working",
            currentTask: "Stabilizing viewport animations & deterministic clock mocks",
            goal: "Achieve <0.5% flake rate across 24 critical user journeys",
            sessionId: "gem-8840d21b-6e3f",
            runtimeSeconds: 492,
            tokensUsed: 74100,
            latestOutput: "Disabled CSS transition jitter via `reducedMotion: reduce`. Next: delegating diff reporter packaging to Codex CLI.",
            updatedAt: "2026-12-23T14:30:40Z",
          },
          {
            agentId: "aider",
            agentName: "Aider",
            role: "collaborator",
            status: "working",
            currentTask: "Authoring checkout & billing page object models",
            goal: "Cover 12 remaining checkout edge-case viewports",
            sessionId: "aid-4410f92c-3d8a",
            runtimeSeconds: 310,
            tokensUsed: 68200,
            latestOutput: "Committed 12 baseline snapshots with masked dynamic timestamps.",
            updatedAt: "2026-12-23T14:29:15Z",
          },
        ],
      },
    ],
    agents: [
      {
        id: "claude",
        name: "Claude Code",
        cliCommand: "claude",
        installed: true,
        version: "2.1.14",
        binaryPath: "/usr/local/bin/claude",
        skillInstalled: true,
        skillPath: "~/.claude/skills/agent-mesh-orchestrator/SKILL.md",
        status: "working",
        resumableSessions: 6,
        totalTokens: 1842600,
        capabilities: ["architecture", "code-review", "multi-file-refactor", "session-resume"],
      },
      {
        id: "codex",
        name: "Codex CLI",
        cliCommand: "codex",
        installed: true,
        version: "0.42.0",
        binaryPath: "/usr/local/bin/codex",
        skillInstalled: true,
        skillPath: "~/.codex/skills/agent-mesh-orchestrator/SKILL.md",
        status: "working",
        resumableSessions: 9,
        totalTokens: 1564200,
        capabilities: ["systems-code", "benchmarking", "queue-resume", "sandbox-exec"],
      },
      {
        id: "gemini",
        name: "Gemini CLI",
        cliCommand: "gemini",
        installed: true,
        version: "0.19.3",
        binaryPath: "/usr/local/bin/gemini",
        skillInstalled: true,
        skillPath: "~/.gemini/skills/agent-mesh-orchestrator/SKILL.md",
        status: "working",
        resumableSessions: 4,
        totalTokens: 982400,
        capabilities: ["security-audit", "long-context", "e2e-testing", "agentapi"],
      },
      {
        id: "aider",
        name: "Aider",
        cliCommand: "aider",
        installed: true,
        version: "0.84.1",
        binaryPath: "/usr/local/bin/aider",
        skillInstalled: true,
        skillPath: "~/.aider/skills/agent-mesh-orchestrator/SKILL.md",
        status: "idle",
        resumableSessions: 3,
        totalTokens: 468100,
        capabilities: ["git-diffs", "ci-workflows", "test-authoring"],
      },
      {
        id: "opencode",
        name: "OpenCode",
        cliCommand: "opencode",
        installed: false,
        version: "—",
        binaryPath: "",
        skillInstalled: false,
        skillPath: "",
        status: "offline",
        resumableSessions: 0,
        totalTokens: 0,
        capabilities: ["terminal-agent", "custom-providers"],
      },
      {
        id: "cursor",
        name: "Cursor CLI",
        cliCommand: "cursor-agent",
        installed: false,
        version: "—",
        binaryPath: "",
        skillInstalled: false,
        skillPath: "",
        status: "offline",
        resumableSessions: 0,
        totalTokens: 0,
        capabilities: ["ide-sync", "inline-edit"],
      },
    ],
    sessions: [
      {
        sessionId: "cld-9b42e108-7a1f",
        agentId: "claude",
        agentName: "Claude Code",
        title: "OAuth2 + Passkey Auth Migration — Lead Orchestrator",
        cwd: "~/workspace/platform-auth",
        status: "working",
        lastActive: "2026-12-23T14:34:12Z",
        tokensUsed: 124800,
        messageCount: 38,
        latestSnippet: "Delegated replay-nonce stress audit to Gemini CLI; 46/46 adapter tests green.",
      },
      {
        sessionId: "cdx-019a7e44-2c8b",
        agentId: "codex",
        agentName: "Codex CLI",
        title: "PKCE Redis Lua Lock & Rotation Middleware",
        cwd: "~/workspace/platform-auth",
        status: "working",
        lastActive: "2026-12-23T14:33:48Z",
        tokensUsed: 98400,
        messageCount: 29,
        latestSnippet: "Atomic CAS token rotation benchmarked at 4.1ms p99 under 500 req/s.",
      },
      {
        sessionId: "gem-3f91c204-8d0e",
        agentId: "gemini",
        agentName: "Gemini CLI",
        title: "WebAuthn Origin Binding Security Audit",
        cwd: "~/workspace/platform-auth",
        status: "waiting",
        lastActive: "2026-12-23T14:32:55Z",
        tokensUsed: 61400,
        messageCount: 17,
        latestSnippet: "Flagged missing rpId strict-match guard when X-Forwarded-Host is set.",
      },
      {
        sessionId: "cdx-019a7d10-9f31",
        agentId: "codex",
        agentName: "Codex CLI",
        title: "GraphQL Federation Supergraph Composition",
        cwd: "~/workspace/graphql-gateway",
        status: "waiting",
        lastActive: "2026-12-23T14:28:04Z",
        tokensUsed: 114200,
        messageCount: 41,
        latestSnippet: "All 3 subgraph contracts pass; p95 latency dropped 38%.",
      },
      {
        sessionId: "gem-8840d21b-6e3f",
        agentId: "gemini",
        agentName: "Gemini CLI",
        title: "Playwright Deterministic Visual Regression",
        cwd: "~/workspace/web-e2e",
        status: "working",
        lastActive: "2026-12-23T14:30:40Z",
        tokensUsed: 74100,
        messageCount: 22,
        latestSnippet: "Stabilized CSS animations; ready to hand off diff reporter to Codex.",
      },
    ],
    dailyTokens: buildDemoCalendar(),
    consoleLogs: [
      {
        id: "LOG-905",
        timestamp: "14:34:12",
        direction: "dispatch",
        fromAgent: "Claude Code (Lead)",
        toAgent: "Codex CLI",
        sessionId: "cdx-019a7e44-2c8b",
        missionId: "MSN-001",
        message: "Patch `rpId` strict-match assertion from Gemini's review note and re-run the 10k replay stress benchmark.",
        tokensDelta: 4200,
      },
      {
        id: "LOG-904",
        timestamp: "14:33:48",
        direction: "response",
        fromAgent: "Codex CLI",
        toAgent: "Claude Code (Lead)",
        sessionId: "cdx-019a7e44-2c8b",
        missionId: "MSN-001",
        message: "Active rollout writer detected -> fell back to `codex queue --thread`. CAS lock verified: 0 double-spends, 4.1ms p99.",
        tokensDelta: 11800,
      },
      {
        id: "LOG-903",
        timestamp: "14:32:55",
        direction: "response",
        fromAgent: "Gemini CLI",
        toAgent: "Claude Code (Lead)",
        sessionId: "gem-3f91c204-8d0e",
        missionId: "MSN-001",
        message: "Security audit complete: 1 medium finding (`X-Forwarded-Host` rpId mismatch). Suggested fix archived in REV-MSN-001.",
        tokensDelta: 9600,
      },
      {
        id: "LOG-902",
        timestamp: "14:30:40",
        direction: "orchestrate",
        fromAgent: "AgentMesh Orchestrator",
        toAgent: "Gemini CLI",
        sessionId: "gem-8840d21b-6e3f",
        missionId: "MSN-003",
        message: "Auto-detected pending subtask T-303 (`pixel-threshold diff reporter`) -> queued proactive handoff to idle Codex worker.",
        tokensDelta: 1850,
      },
      {
        id: "LOG-901",
        timestamp: "14:28:04",
        direction: "system",
        fromAgent: "Bridge Telemetry",
        toAgent: "Obsidian Cockpit",
        sessionId: "local-bridge",
        message: "Auto-discovery scanned 6 agent runtimes: 4 active (Claude Code, Codex CLI, Gemini CLI, Aider), 22 resumable sessions indexed.",
      },
    ],
  };
}

exports["createDemoTelemetry"] = createDemoTelemetry;

  },
  "src/settings.ts": function(require, module, exports, __req) {
const { PluginSettingTab, Setting } = require("obsidian");
const DEFAULT_SETTINGS                    = {
  telemetryPath: ".agentmesh/telemetry.json",
  commandQueuePath: ".agentmesh/command_queue.json",
  bridgeScriptPath: ".obsidian/plugins/obsidian-agent-mesh/bridge/agent_mesh_bridge.py",
  bootstrapScriptPath: ".obsidian/plugins/obsidian-agent-mesh/bridge/bootstrap_agent_mesh.py",
  pythonExecutable: "python",
  autoRefreshSeconds: 15,
  proactiveDelegation: true,
  defaultTab: "missions",
};
class AgentMeshSettingTab extends PluginSettingTab {
  plugin                    ;

  constructor(app     , plugin                    ) {
    super(app, plugin         );
    this.plugin = plugin;
  }

  display()       {
    const { containerEl } = this;
    containerEl.empty();

    containerEl.createEl("h2", { text: "AgentMesh — Multi-Agent Orchestrator" });
    containerEl.createEl("p", {
      text: "Local-first configuration for the Obsidian cockpit, Python session bridge, and mobile command queue.",
      cls: "setting-item-description",
    });

    new Setting(containerEl)
      .setName("Telemetry JSON path")
      .setDesc("Vault-relative path written by `agent_mesh_bridge.py collect-telemetry`.")
      .addText((text) =>
        text
          .setPlaceholder(".agentmesh/telemetry.json")
          .setValue(this.plugin.settings.telemetryPath)
          .onChange(async (value) => {
            this.plugin.settings.telemetryPath = value.trim() || DEFAULT_SETTINGS.telemetryPath;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Mobile command queue path")
      .setDesc("Vault-relative queue file used when dispatching actions from Obsidian Mobile.")
      .addText((text) =>
        text
          .setPlaceholder(".agentmesh/command_queue.json")
          .setValue(this.plugin.settings.commandQueuePath)
          .onChange(async (value) => {
            this.plugin.settings.commandQueuePath = value.trim() || DEFAULT_SETTINGS.commandQueuePath;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Bridge script path")
      .setDesc("Vault-relative or absolute path to `bridge/agent_mesh_bridge.py`.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS.bridgeScriptPath)
          .setValue(this.plugin.settings.bridgeScriptPath)
          .onChange(async (value) => {
            this.plugin.settings.bridgeScriptPath = value.trim() || DEFAULT_SETTINGS.bridgeScriptPath;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Bootstrap script path")
      .setDesc("Vault-relative or absolute path to `bridge/bootstrap_agent_mesh.py`.")
      .addText((text) =>
        text
          .setPlaceholder(DEFAULT_SETTINGS.bootstrapScriptPath)
          .setValue(this.plugin.settings.bootstrapScriptPath)
          .onChange(async (value) => {
            this.plugin.settings.bootstrapScriptPath = value.trim() || DEFAULT_SETTINGS.bootstrapScriptPath;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Python executable")
      .setDesc("Command used to invoke the local stdlib Python 3.9+ bridge (`python` or `python3`).")
      .addText((text) =>
        text
          .setPlaceholder("python")
          .setValue(this.plugin.settings.pythonExecutable)
          .onChange(async (value) => {
            this.plugin.settings.pythonExecutable = value.trim() || "python";
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Auto-refresh interval (seconds)")
      .setDesc("How often the cockpit reloads telemetry from disk (0 disables polling).")
      .addText((text) =>
        text
          .setValue(String(this.plugin.settings.autoRefreshSeconds))
          .onChange(async (value) => {
            const num = Math.max(0, Math.min(300, Number(value) || 0));
            this.plugin.settings.autoRefreshSeconds = num;
            await this.plugin.saveSettings();
          }),
      );

    new Setting(containerEl)
      .setName("Proactive Lead delegation hints")
      .setDesc("Highlight unaudited subtasks and offer one-click collaborator delegation in the Inspector.")
      .addToggle((toggle) =>
        toggle
          .setValue(this.plugin.settings.proactiveDelegation)
          .onChange(async (value) => {
            this.plugin.settings.proactiveDelegation = value;
            await this.plugin.saveSettings();
            await this.plugin.refreshAllViews();
          }),
      );
  }
}

exports["AgentMeshSettingTab"] = AgentMeshSettingTab;
exports["DEFAULT_SETTINGS"] = DEFAULT_SETTINGS;

  },
  "src/views/cockpit-view.ts": function(require, module, exports, __req) {
const { ItemView, Notice } = require("obsidian");
const { buildSessionDispatchArgs, buildTokenHeatmap, computeMissionProgress, formatDuration, formatTokens, selectCollaboratorForDelegation } = __req("src/analytics.ts");
const AGENT_MESH_VIEW_TYPE = "agent-mesh-cockpit-view";
class AgentMeshCockpitView extends ItemView {
  plugin                   ;
  activeTab                                               ;
  selectedMissionId               ;
  selectedHeatmapAgent        ;
  consoleDraftPrompt        ;
  consoleTargetSessionId        ;
  composerOpen         ;
  draftMode                   ;
  draftTitle        ;
  draftCategory        ;
  draftLeadId        ;
  draftCollabIds          ;
  draftSessionId        ;
  draftPrompt        ;
  draftReadonly         ;

  constructor(leaf               , plugin                   ) {
    super(leaf);
    this.plugin = plugin;
    this.activeTab = plugin.settings.defaultTab || "missions";
    this.selectedMissionId = null;
    this.selectedHeatmapAgent = "all";
    this.consoleDraftPrompt = "";
    this.consoleTargetSessionId = "";
    this.composerOpen = false;
    this.draftMode = "collab";
    this.draftTitle = "";
    this.draftCategory = "Engineering";
    this.draftLeadId = "claude";
    this.draftCollabIds = ["codex"];
    this.draftSessionId = "new";
    this.draftPrompt = "";
    this.draftReadonly = true;
  }

  getViewType()         {
    return AGENT_MESH_VIEW_TYPE;
  }

  getDisplayText()         {
    return "AgentMesh Cockpit";
  }

  getIcon()         {
    return "network";
  }

  async onOpen()                {
    await this.plugin.reloadTelemetry();
    this.render();
  }

  async onClose()                {
    this.contentEl.empty();
  }

  setTab(tab                                               )       {
    this.activeTab = tab;
    this.render();
  }

  render()       {
    const root = this.contentEl;
    root.empty();
    root.addClass("am-root");

    const data = this.plugin.getTelemetry();
    if (!this.selectedMissionId && data.missions.length > 0) {
      this.selectedMissionId = data.missions[0].id;
    }

    // Top Header Bar
    const header = root.createDiv({ cls: "am-header" });
    const brand = header.createDiv({ cls: "am-brand" });
    const titleRow = brand.createDiv({ cls: "am-title-row" });
    titleRow.createSpan({ cls: "am-live-dot" });
    titleRow.createEl("h1", { text: "AgentMesh", cls: "am-title" });
    titleRow.createSpan({
      text: data.mode === "live" ? "LIVE BRIDGE" : "DEMO WORKSPACE",
      cls: `am-mode-badge ${data.mode === "live" ? "am-badge-live" : "am-badge-demo"}`,
    });
    brand.createDiv({
      text: `${data.vaultName} · Local-First Multi-Agent Orchestrator · Updated ${data.generatedAt.slice(11, 19)} UTC`,
      cls: "am-subtitle",
    });

    const actions = header.createDiv({ cls: "am-header-actions" });
    const orchBtn = actions.createEl("button", {
      text: "Auto-Orchestrate",
      cls: "am-btn am-btn-emerald",
    });
    orchBtn.addEventListener("click", () => {
      void this.handleAutoOrchestrate();
    });

    const newBtn = actions.createEl("button", {
      text: "+ New Mission",
      cls: "am-btn am-btn-ghost",
    });
    newBtn.addEventListener("click", () => {
      this.composerOpen = !this.composerOpen;
      this.activeTab = "missions";
      this.render();
    });

    const scanBtn = actions.createEl("button", {
      text: "Scan & Configure Local Agents",
      cls: "am-btn am-btn-primary",
    });
    scanBtn.addEventListener("click", () => {
      void this.handleAutoSetup();
    });

    const refreshBtn = actions.createEl("button", {
      text: "Refresh Telemetry",
      cls: "am-btn am-btn-ghost",
    });
    refreshBtn.addEventListener("click", async () => {
      await this.plugin.reloadTelemetry();
      new Notice("AgentMesh telemetry refreshed.");
      this.render();
    });

    // KPI Summary Strip
    this.renderKpiStrip(root, data);

    // Navigation Tabs
    const tabBar = root.createDiv({ cls: "am-tabs" });
    const tabs                                                                  = [
      { id: "missions", label: `Mission Control (${data.missions.length})` },
      { id: "fleet", label: `Agent Fleet & Sessions (${data.agents.filter((a) => a.installed).length}/${data.agents.length})` },
      { id: "calendar", label: "Token Heatmap Calendar" },
      { id: "console", label: `Live Console (${data.consoleLogs.length})` },
    ];
    for (const t of tabs) {
      const btn = tabBar.createEl("button", {
        text: t.label,
        cls: `am-tab ${this.activeTab === t.id ? "is-active" : ""}`,
      });
      btn.addEventListener("click", () => this.setTab(t.id));
    }

    // Active Tab Body
    const body = root.createDiv({ cls: "am-body" });
    if (this.activeTab === "missions") {
      this.renderMissionsTab(body, data);
    } else if (this.activeTab === "fleet") {
      this.renderFleetTab(body, data);
    } else if (this.activeTab === "calendar") {
      this.renderCalendarTab(body, data);
    } else {
      this.renderConsoleTab(body, data);
    }
  }

          renderKpiStrip(container             , data                  )       {
    const strip = container.createDiv({ cls: "am-kpi-grid" });
    const activeMissions = data.missions.filter((m) => m.status === "active" || m.status === "review").length;
    const onlineAgents = data.agents.filter((a) => a.installed).length;
    const workingAgents = data.agents.filter((a) => a.status === "working").length;
    const totalResumable = data.agents.reduce((sum, a) => sum + a.resumableSessions, 0);
    const totalTokens = data.agents.reduce((sum, a) => sum + a.totalTokens, 0);

    const cards = [
      { label: "Active Missions", value: String(activeMissions), meta: `${data.missions.length} total tracked`, tone: "indigo" },
      { label: "Local Agent Fleet", value: `${onlineAgents} Ready`, meta: `${workingAgents} currently working`, tone: "emerald" },
      { label: "Resumable Sessions", value: String(totalResumable), meta: "UUID + CWD indexed", tone: "cyan" },
      { label: "Cumulative Tokens", value: formatTokens(totalTokens), meta: "90-day local telemetry", tone: "amber" },
    ];

    for (const c of cards) {
      const card = strip.createDiv({ cls: `am-kpi-card am-tone-${c.tone}` });
      card.createDiv({ text: c.label, cls: "am-kpi-label" });
      card.createDiv({ text: c.value, cls: "am-kpi-value" });
      card.createDiv({ text: c.meta, cls: "am-kpi-meta" });
    }
  }

          renderMissionsTab(container             , data                  )       {
    if (this.composerOpen) {
      this.renderMissionComposer(container, data);
    }
    const layout = container.createDiv({ cls: "am-missions-layout" });
    const listCol = layout.createDiv({ cls: "am-mission-list" });

    for (const mission of data.missions) {
      const prog = computeMissionProgress(mission);
      const isSelected = this.selectedMissionId === mission.id;
      const card = listCol.createDiv({
        cls: `am-mission-card ${isSelected ? "is-selected" : ""}`,
      });
      card.addEventListener("click", () => {
        this.selectedMissionId = mission.id;
        this.render();
      });

      const top = card.createDiv({ cls: "am-mission-top" });
      const badges = top.createDiv({ cls: "am-badge-group" });
      badges.createSpan({ text: mission.id, cls: "am-id-pill" });
      badges.createSpan({ text: mission.priority, cls: `am-prio-pill am-prio-${mission.priority.toLowerCase()}` });
      badges.createSpan({ text: mission.category, cls: "am-cat-pill" });
      top.createSpan({
        text: mission.status.toUpperCase(),
        cls: `am-status-pill am-status-${mission.status}`,
      });

      card.createEl("h3", { text: mission.title, cls: "am-mission-title" });
      card.createEl("p", { text: mission.summary, cls: "am-mission-summary" });

      // Lead -> Collaborator Animated Pipeline
      const pipeline = card.createDiv({ cls: "am-pipeline" });
      const leadNode = pipeline.createSpan({
        text: `LEAD · ${mission.leadAgentId.toUpperCase()}`,
        cls: `am-agent-chip am-agent-${mission.leadAgentId}`,
      });
      leadNode.setAttr("title", "Lead orchestrating agent");
      pipeline.createSpan({ cls: "am-pipe-connector" });
      for (const collabId of mission.collaboratorIds) {
        pipeline.createSpan({
          text: collabId.toUpperCase(),
          cls: `am-agent-chip am-agent-${collabId}`,
        });
      }

      // Dynamic Progress Bar
      const progWrap = card.createDiv({ cls: "am-progress-wrap" });
      const progHead = progWrap.createDiv({ cls: "am-progress-head" });
      progHead.createSpan({ text: prog.label, cls: "am-progress-label" });
      progHead.createSpan({ text: `${prog.percent}%`, cls: "am-progress-pct" });
      const track = progWrap.createDiv({ cls: "am-progress-track" });
      const fill = track.createDiv({ cls: "am-progress-fill" });
      fill.style.width = `${prog.percent}%`;

      const foot = card.createDiv({ cls: "am-mission-foot" });
      foot.createSpan({ text: `${mission.assignments.length} agents bound`, cls: "am-foot-meta" });
      foot.createSpan({ text: `${formatTokens(mission.totalTokens)} tokens`, cls: "am-foot-meta" });
      foot.createSpan({ text: "Click to inspect →", cls: "am-foot-cta" });
    }

    // Clickable Mission Drill-Down Inspector Drawer
    const selected = data.missions.find((m) => m.id === this.selectedMissionId) ?? data.missions[0];
    if (selected) {
      this.renderMissionInspector(layout, selected, data);
    }
  }

          renderMissionInspector(
    container             ,
    mission         ,
    data                  ,
  )       {
    const drawer = container.createDiv({ cls: "am-inspector" });
    const prog = computeMissionProgress(mission);

    const head = drawer.createDiv({ cls: "am-inspector-head" });
    const headLeft = head.createDiv();
    headLeft.createSpan({ text: `MISSION INSPECTOR · ${mission.id}`, cls: "am-eyebrow" });
    headLeft.createEl("h2", { text: mission.title, cls: "am-inspector-title" });

    const headActions = head.createDiv({ cls: "am-inspector-actions" });
    const delegateBtn = headActions.createEl("button", {
      text: "Proactively Delegate to Collaborator",
      cls: "am-btn am-btn-primary am-btn-sm",
    });
    delegateBtn.addEventListener("click", () => {
      void this.handleProactiveDelegate(mission, data);
    });

    const reviewBtn = headActions.createEl("button", {
      text: "Open Review Note",
      cls: "am-btn am-btn-ghost am-btn-sm",
    });
    reviewBtn.addEventListener("click", () => {
      void this.openVaultNote(mission.reviewNotePath);
    });

    const assignBtn = headActions.createEl("button", {
      text: "Reassign / Orchestrate",
      cls: "am-btn am-btn-ghost am-btn-sm",
    });
    assignBtn.addEventListener("click", () => {
      this.draftTitle = mission.title;
      this.draftCategory = mission.category;
      this.draftMode = mission.collaboratorIds.length > 0 ? "collab" : "solo";
      this.draftLeadId = mission.leadAgentId;
      this.draftCollabIds = [...mission.collaboratorIds];
      this.draftPrompt = `Coordinate ${mission.title}: Lead (${mission.leadAgentId}) drives execution and peer collaborators perform independent verification.`;
      this.composerOpen = true;
      this.render();
    });

    // Dynamic Progress Summary inside Inspector
    const summaryBar = drawer.createDiv({ cls: "am-inspector-summary" });
    summaryBar.createSpan({ text: `Computed Progress: ${prog.percent}% (${prog.label})` });
    summaryBar.createSpan({ text: `Total Tokens: ${formatTokens(mission.totalTokens)}` });

    // Working Agents Detail Cards
    drawer.createEl("h3", { text: "Active Agent Assignments", cls: "am-section-title" });
    const agentsList = drawer.createDiv({ cls: "am-assignment-list" });

    for (const asg of mission.assignments) {
      const card = agentsList.createDiv({ cls: "am-assignment-card" });
      const top = card.createDiv({ cls: "am-assignment-top" });
      const who = top.createDiv({ cls: "am-assignment-who" });
      who.createSpan({ cls: `am-dot am-dot-${asg.status}` });
      who.createSpan({ text: asg.agentName, cls: "am-assignment-name" });
      who.createSpan({ text: asg.role.toUpperCase(), cls: "am-role-tag" });
      top.createSpan({ text: asg.sessionId, cls: "am-session-pill" });

      const kv = card.createDiv({ cls: "am-kv-grid" });
      kv.createDiv({ cls: "am-kv-item" }).innerHTML = `<strong>Task:</strong> ${this.escapeHtml(asg.currentTask)}`;
      kv.createDiv({ cls: "am-kv-item" }).innerHTML = `<strong>Goal:</strong> ${this.escapeHtml(asg.goal)}`;

      const metrics = card.createDiv({ cls: "am-assignment-metrics" });
      metrics.createSpan({ text: `Runtime: ${formatDuration(asg.runtimeSeconds)}` });
      metrics.createSpan({ text: `Tokens: ${formatTokens(asg.tokensUsed)}` });
      metrics.createSpan({ text: `Status: ${asg.status}` });

      const outputBox = card.createDiv({ cls: "am-output-snippet" });
      outputBox.createDiv({ text: "LATEST OUTPUT SNIPPET", cls: "am-snippet-label" });
      outputBox.createEl("p", { text: asg.latestOutput, cls: "am-snippet-text" });

      const cardBtns = card.createDiv({ cls: "am-assignment-actions" });
      const readBtn = cardBtns.createEl("button", {
        text: "Read Latest Output",
        cls: "am-btn am-btn-ghost am-btn-xs",
      });
      readBtn.addEventListener("click", () => {
        void this.handleReadOutput(asg.agentId, asg.sessionId, asg.agentName);
      });
    }

    // Subtasks & Peer Reviews checklist
    drawer.createEl("h3", { text: "Subtasks & Peer Verification", cls: "am-section-title" });
    const taskList = drawer.createDiv({ cls: "am-task-list" });
    for (const task of mission.tasks) {
      const row = taskList.createDiv({ cls: `am-task-row ${task.completed ? "is-done" : ""}` });
      row.createSpan({ text: task.completed ? "✓" : "○", cls: "am-task-check" });
      row.createSpan({ text: `${task.id} · ${task.title}`, cls: "am-task-title" });
      row.createSpan({ text: task.ownerAgentId, cls: `am-agent-chip am-agent-${task.ownerAgentId}` });
      row.createSpan({
        text: task.audited ? "AUDITED" : task.completed ? "NEEDS AUDIT" : "IN PROGRESS",
        cls: `am-audit-tag ${task.audited ? "is-audited" : "is-pending"}`,
      });
    }
  }

          renderFleetTab(container             , data                  )       {
    container.createEl("h2", { text: "Auto-Detected Local Agent Fleet", cls: "am-section-title" });
    const grid = container.createDiv({ cls: "am-fleet-grid" });

    const totalFleetTokens = Math.max(
      1,
      data.agents.reduce((s, a) => s + a.totalTokens, 0),
    );

    for (const agent of data.agents) {
      const card = grid.createDiv({
        cls: `am-fleet-card ${agent.installed ? "is-installed" : "is-missing"}`,
      });
      const top = card.createDiv({ cls: "am-fleet-top" });
      const left = top.createDiv({ cls: "am-assignment-who" });
      left.createSpan({ cls: `am-dot am-dot-${agent.status}` });
      left.createEl("strong", { text: agent.name });
      top.createSpan({
        text: agent.installed ? `v${agent.version}` : "NOT INSTALLED",
        cls: `am-status-pill ${agent.installed ? "am-status-active" : "am-status-queued"}`,
      });

      card.createDiv({
        text: agent.installed ? `${agent.binaryPath}` : `CLI \`${agent.cliCommand}\` not found on PATH`,
        cls: "am-mono-path",
      });

      const share = Math.round((agent.totalTokens / totalFleetTokens) * 100);
      const stats = card.createDiv({ cls: "am-fleet-stats" });
      stats.createSpan({ text: `Sessions: ${agent.resumableSessions}` });
      stats.createSpan({ text: `Tokens: ${formatTokens(agent.totalTokens)} (${share}%)` });
      stats.createSpan({ text: agent.skillInstalled ? "Skill: Installed" : "Skill: Pending" });

      const caps = card.createDiv({ cls: "am-cap-row" });
      for (const cap of agent.capabilities) {
        caps.createSpan({ text: cap, cls: "am-cap-pill" });
      }
    }

    container.createEl("h2", { text: "Resumable Session Registry", cls: "am-section-title" });
    const tableWrap = container.createDiv({ cls: "am-table-wrap" });
    const table = tableWrap.createEl("table", { cls: "am-table" });
    const thead = table.createEl("thead").createEl("tr");
    for (const col of ["Session ID", "Agent", "Title / Workspace", "Tokens", "Status", "Action"]) {
      thead.createEl("th", { text: col });
    }
    const tbody = table.createEl("tbody");
    for (const s of data.sessions) {
      const tr = tbody.createEl("tr");
      tr.createEl("td", { text: s.sessionId, cls: "am-mono-cell" });
      tr.createEl("td", { text: s.agentName });
      const titleTd = tr.createEl("td");
      titleTd.createDiv({ text: s.title, cls: "am-session-title" });
      titleTd.createDiv({ text: s.cwd, cls: "am-mono-path" });
      tr.createEl("td", { text: formatTokens(s.tokensUsed) });
      tr.createEl("td", { text: s.status.toUpperCase() });
      const actionTd = tr.createEl("td");
      const btn = actionTd.createEl("button", { text: "Read Output", cls: "am-btn am-btn-ghost am-btn-xs" });
      btn.addEventListener("click", () => {
        void this.handleReadOutput(s.agentId, s.sessionId, s.agentName);
      });
    }
  }

          renderCalendarTab(container             , data                  )       {
    const filterBar = container.createDiv({ cls: "am-filter-bar" });
    const installedAgents = data.agents.filter((a) => a.installed);
    const pills = [
      { id: "all", label: "All Agents" },
      ...installedAgents.map((a) => ({ id: a.id, label: a.name })),
    ];

    for (const p of pills) {
      const btn = filterBar.createEl("button", {
        text: p.label,
        cls: `am-filter-pill ${this.selectedHeatmapAgent === p.id ? "is-active" : ""}`,
      });
      btn.addEventListener("click", () => {
        this.selectedHeatmapAgent = p.id;
        this.render();
      });
    }

    const summary = buildTokenHeatmap(data.dailyTokens, this.selectedHeatmapAgent);
    const kpi = container.createDiv({ cls: "am-heatmap-kpis" });
    kpi.createDiv({ cls: "am-hm-stat" }).innerHTML = `<span>90d Total</span><strong>${formatTokens(summary.totalTokens)}</strong>`;
    kpi.createDiv({ cls: "am-hm-stat" }).innerHTML = `<span>Active Days</span><strong>${summary.activeDays} / ${summary.cells.length}</strong>`;
    kpi.createDiv({ cls: "am-hm-stat" }).innerHTML = `<span>Current Streak</span><strong>${summary.streakDays} days</strong>`;
    kpi.createDiv({ cls: "am-hm-stat" }).innerHTML = `<span>Peak Day</span><strong>${summary.peakDay ? `${summary.peakDay.date} (${formatTokens(summary.peakDay.tokens)})` : "—"}</strong>`;

    const heatWrap = container.createDiv({ cls: "am-heatmap-panel" });
    const grid = heatWrap.createDiv({ cls: "am-heatmap-grid" });
    for (const cell of summary.cells) {
      const el = grid.createDiv({ cls: `am-hm-cell am-hm-lvl-${cell.level}` });
      el.setAttr(
        "title",
        `${cell.date}: ${formatTokens(cell.tokens)} tokens (${cell.sessionsCount} sessions)`,
      );
    }

    const legend = heatWrap.createDiv({ cls: "am-heatmap-legend" });
    legend.createSpan({ text: "Less" });
    for (const lvl of [0, 1, 2, 3, 4]) {
      legend.createSpan({ cls: `am-hm-cell am-hm-lvl-${lvl}` });
    }
    legend.createSpan({ text: "More" });

    // 14-day breakdown bar chart
    container.createEl("h3", { text: "Last 14 Days Token Velocity", cls: "am-section-title" });
    const barsWrap = container.createDiv({ cls: "am-bars-chart" });
    const max14 = Math.max(1, ...summary.last14Days.map((d) => d.tokens));
    for (const day of summary.last14Days) {
      const col = barsWrap.createDiv({ cls: "am-bar-col" });
      const bar = col.createDiv({ cls: "am-bar-fill" });
      bar.style.height = `${Math.max(4, Math.round((day.tokens / max14) * 100))}%`;
      bar.setAttr("title", `${day.date}: ${formatTokens(day.tokens)} tokens`);
      col.createSpan({ text: day.date.slice(5), cls: "am-bar-label" });
    }
  }

          renderConsoleTab(container             , data                  )       {
    const composer = container.createDiv({ cls: "am-console-composer" });
    const select = composer.createEl("select", { cls: "am-select" });
    for (const s of data.sessions) {
      const opt = select.createEl("option", {
        text: `${s.agentName} · ${s.sessionId} (${s.title.slice(0, 32)})`,
        value: `${s.agentId}::${s.sessionId}`,
      });
      if (!this.consoleTargetSessionId) {
        this.consoleTargetSessionId = opt.value;
      }
    }
    select.value = this.consoleTargetSessionId;
    select.addEventListener("change", () => {
      this.consoleTargetSessionId = select.value;
    });

    const input = composer.createEl("input", {
      type: "text",
      placeholder: "Send a cross-agent command or review request to the selected session...",
      cls: "am-input",
    });
    input.value = this.consoleDraftPrompt;
    input.addEventListener("input", () => {
      this.consoleDraftPrompt = input.value;
    });

    const sendBtn = composer.createEl("button", {
      text: "Dispatch to Session",
      cls: "am-btn am-btn-primary",
    });
    sendBtn.addEventListener("click", () => {
      void this.handleConsoleDispatch();
    });

    const feed = container.createDiv({ cls: "am-console-feed" });
    for (const log of data.consoleLogs) {
      const row = feed.createDiv({ cls: `am-console-row am-dir-${log.direction}` });
      const meta = row.createDiv({ cls: "am-console-meta" });
      meta.createSpan({ text: log.timestamp, cls: "am-mono-cell" });
      meta.createSpan({ text: log.direction.toUpperCase(), cls: `am-dir-badge am-dir-${log.direction}` });
      meta.createSpan({ text: `${log.fromAgent} → ${log.toAgent}`, cls: "am-console-route" });
      meta.createSpan({ text: log.sessionId, cls: "am-session-pill" });
      if (log.tokensDelta) {
        meta.createSpan({ text: `+${formatTokens(log.tokensDelta)} tok`, cls: "am-foot-meta" });
      }
      row.createDiv({ text: log.message, cls: "am-console-msg" });
    }
  }

          renderMissionComposer(container             , data                  )       {
    const box = container.createDiv({ cls: "am-composer-drawer" });
    const head = box.createDiv({ cls: "am-inspector-head" });
    const left = head.createDiv();
    left.createSpan({ text: "MULTI-AGENT ORCHESTRATOR DRAWER", cls: "am-eyebrow" });
    left.createEl("h3", {
      text: "Create or Reassign Mission (Solo vs Lead + Collaborators)",
      cls: "am-composer-title",
    });
    const closeBtn = head.createEl("button", { text: "Close", cls: "am-btn am-btn-ghost am-btn-xs" });
    closeBtn.addEventListener("click", () => {
      this.composerOpen = false;
      this.render();
    });

    const grid = box.createDiv({ cls: "am-composer-grid" });
    const titleInp = grid.createEl("input", {
      type: "text",
      placeholder: "Mission title (e.g. Migrate API Gateway to v2)",
      cls: "am-input",
    });
    titleInp.value = this.draftTitle;
    titleInp.addEventListener("input", () => {
      this.draftTitle = titleInp.value;
    });

    const modeRow = grid.createDiv({ cls: "am-mode-switch" });
    for (const [m, lbl] of [
      ["solo", "Solo Agent"],
      ["collab", "Lead + Collaborators"],
    ]         ) {
      const b = modeRow.createEl("button", {
        text: lbl,
        cls: `am-filter-pill ${this.draftMode === m ? "is-active" : ""}`,
      });
      b.addEventListener("click", () => {
        this.draftMode = m;
        this.render();
      });
    }

    const row2 = box.createDiv({ cls: "am-composer-grid" });
    const leadSel = row2.createEl("select", { cls: "am-select" });
    for (const ag of data.agents) {
      const opt = leadSel.createEl("option", {
        text: `Lead: ${ag.name}${ag.installed ? "" : " (not installed)"}`,
        value: ag.id,
      });
      if (ag.id === this.draftLeadId) opt.selected = true;
    }
    leadSel.addEventListener("change", () => {
      this.draftLeadId = leadSel.value;
      this.draftCollabIds = this.draftCollabIds.filter((x) => x !== this.draftLeadId);
      this.render();
    });

    const sessSel = row2.createEl("select", { cls: "am-select" });
    sessSel.createEl("option", { text: "Bind Target Session: New Session", value: "new" });
    for (const s of data.sessions) {
      const opt = sessSel.createEl("option", {
        text: `Bind: ${s.agentName} · ${s.sessionId.slice(0, 12)} (${s.title.slice(0, 26)})`,
        value: `${s.agentId}::${s.sessionId}`,
      });
      if (opt.value === this.draftSessionId) opt.selected = true;
    }
    sessSel.addEventListener("change", () => {
      this.draftSessionId = sessSel.value;
    });

    if (this.draftMode === "collab") {
      const collabBar = box.createDiv({ cls: "am-filter-bar" });
      for (const ag of data.agents) {
        if (ag.id === this.draftLeadId) continue;
        const active = this.draftCollabIds.includes(ag.id);
        const cb = collabBar.createEl("button", {
          text: `${active ? "✓ " : "+ "}${ag.name}`,
          cls: `am-filter-pill ${active ? "is-active" : ""}`,
        });
        cb.addEventListener("click", () => {
          this.draftCollabIds = active
            ? this.draftCollabIds.filter((x) => x !== ag.id)
            : [...this.draftCollabIds, ag.id];
          this.render();
        });
      }
    }

    const promptArea = box.createEl("textarea", {
      placeholder: "Mission instructions, acceptance criteria, or peer review scope...",
      cls: "am-textarea",
    });
    promptArea.value = this.draftPrompt;
    promptArea.addEventListener("input", () => {
      this.draftPrompt = promptArea.value;
    });

    const foot = box.createDiv({ cls: "am-composer-foot" });
    const roLabel = foot.createEl("label", { cls: "am-check-lbl" });
    const roChk = roLabel.createEl("input", { type: "checkbox" });
    roChk.checked = this.draftReadonly;
    roChk.addEventListener("change", () => {
      this.draftReadonly = roChk.checked;
    });
    roLabel.createSpan({ text: "Read-only sandbox for peer review (--readonly)" });

    const runBtn = foot.createEl("button", {
      text: "Dispatch Mission to Local Bridge",
      cls: "am-btn am-btn-primary am-btn-sm",
    });
    runBtn.addEventListener("click", () => {
      void this.handleSubmitComposer(data);
    });
  }

          async handleSubmitComposer(data                  )                {
    const title = this.draftTitle.trim() || "Untitled AgentMesh Mission";
    const prompt = this.draftPrompt.trim() || `Execute mission "${title}" and log outputs to AgentMesh/REVIEWS/.`;
    const [boundAgent, boundSess] = this.draftSessionId.includes("::")
      ? this.draftSessionId.split("::")
      : [this.draftMode === "collab" && this.draftCollabIds[0] ? this.draftCollabIds[0] : this.draftLeadId, "new"];
    const args = buildSessionDispatchArgs({
      agentId: boundAgent,
      sessionId: boundSess,
      prompt: `[AgentMesh Mission: ${title} | Mode: ${this.draftMode} | Lead: ${this.draftLeadId}] ${prompt}`,
      readonly: this.draftReadonly,
    });
    const res = await this.plugin.bridge.runBridgeCommand("send", args, {
      agent: boundAgent,
      session: boundSess,
      message: prompt,
    });
    this.plugin.appendConsoleLog({
      id: `LOG-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      direction: "orchestrate",
      fromAgent: `${this.draftLeadId.toUpperCase()} (${this.draftMode})`,
      toAgent: boundAgent.toUpperCase(),
      sessionId: boundSess,
      message: res.mode === "mobile-queued" ? res.stdout : `${title}: ${prompt}`,
    });
    new Notice(
      res.mode === "mobile-queued"
        ? `Queued "${title}" for desktop bridge sync.`
        : `Dispatched "${title}" to ${boundAgent.toUpperCase()} (${boundSess}).`,
    );
    this.composerOpen = false;
    this.render();
  }

          async handleAutoOrchestrate()                {
    new Notice("Running proactive Lead orchestration scan across all missions...");
    const res = await this.plugin.bridge.runBridgeCommand(
      "orchestrate",
      ["orchestrate", "--json"],
      { action: "proactive_scan" },
    );
    this.plugin.appendConsoleLog({
      id: `LOG-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      direction: "orchestrate",
      fromAgent: "Lead Orchestrator",
      toAgent: "Peer Fleet",
      sessionId: "auto-orchestrate",
      message: res.stdout || res.stderr || "Proactive orchestration cycle completed.",
    });
    new Notice(res.ok ? "Proactive orchestration cycle completed." : `Orchestrate warning: ${res.stderr.slice(0, 120)}`);
    await this.plugin.reloadTelemetry();
    this.render();
  }

          async handleAutoSetup()                {
    new Notice("Scanning local AI agent runtimes & configuring AgentMesh...");
    const res = await this.plugin.bridge.runBootstrapApply();
    this.plugin.appendConsoleLog({
      id: `LOG-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      direction: "system",
      fromAgent: "Bootstrap Runner",
      toAgent: "Local Fleet",
      sessionId: "bootstrap",
      message: res.ok ? res.stdout || "Local agent discovery & setup completed." : `Bootstrap error: ${res.stderr}`,
    });
    if (res.ok) {
      new Notice(
        res.mode === "mobile-queued"
          ? "Queued bootstrap setup for desktop sync."
          : "Local agents discovered & configured!",
      );
      await this.plugin.reloadTelemetry();
    } else {
      new Notice(`Auto-setup warning: ${res.stderr.slice(0, 140)}`);
    }
    this.render();
  }

          async handleReadOutput(agentId        , sessionId        , agentName        )                {
    const res = await this.plugin.bridge.runBridgeCommand(
      "read-output",
      ["read-output", "--agent", agentId, "--session", sessionId, "--json"],
      { agent: agentId, session: sessionId },
    );
    this.plugin.appendConsoleLog({
      id: `LOG-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      direction: "response",
      fromAgent: agentName,
      toAgent: "Obsidian Cockpit",
      sessionId,
      message: res.stdout || res.stderr || "No output returned.",
    });
    new Notice(res.mode === "mobile-queued" ? `Queued read-output for ${agentName}` : `Fetched latest output from ${agentName}`);
    this.render();
  }

          async handleProactiveDelegate(mission         , data                  )                {
    const target = selectCollaboratorForDelegation(mission, data.agents, data.sessions);
    if (!target) {
      new Notice("No installed collaborator agent available for delegation.");
      return;
    }
    const prompt = `[AgentMesh Delegation · ${mission.id}] Take over subtask "${target.taskTitle}" and archive verification notes to ${mission.reviewNotePath}.`;
    const cliArgs = buildSessionDispatchArgs({
      agentId: target.agentId,
      sessionId: target.sessionId,
      prompt,
    });
    const res = await this.plugin.bridge.runBridgeCommand("send", cliArgs, {
      agent: target.agentId,
      session: target.sessionId,
      message: prompt,
    });
    this.plugin.appendConsoleLog({
      id: `LOG-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      direction: "orchestrate",
      fromAgent: `${mission.leadAgentId.toUpperCase()} (Lead)`,
      toAgent: target.agentId.toUpperCase(),
      sessionId: target.sessionId,
      missionId: mission.id,
      message: res.mode === "mobile-queued" ? res.stdout : prompt,
    });
    new Notice(`Delegated "${target.taskTitle}" to ${target.agentId.toUpperCase()}`);
    this.render();
  }

          async handleConsoleDispatch()                {
    const prompt = this.consoleDraftPrompt.trim();
    if (!prompt || !this.consoleTargetSessionId.includes("::")) {
      new Notice("Select a session and enter a message first.");
      return;
    }
    const [agentId, sessionId] = this.consoleTargetSessionId.split("::");
    const cliArgs = buildSessionDispatchArgs({ agentId, sessionId, prompt });
    const res = await this.plugin.bridge.runBridgeCommand("send", cliArgs, {
      agent: agentId,
      session: sessionId,
      message: prompt,
    });
    this.plugin.appendConsoleLog({
      id: `LOG-${Date.now().toString(36)}`,
      timestamp: new Date().toISOString().slice(11, 19),
      direction: "dispatch",
      fromAgent: "Operator (Obsidian)",
      toAgent: agentId.toUpperCase(),
      sessionId,
      message: res.mode === "mobile-queued" ? res.stdout : prompt,
    });
    this.consoleDraftPrompt = "";
    this.render();
  }

          async openVaultNote(notePath        )                {
    const exists = await this.app.vault.adapter.exists(notePath);
    if (!exists) {
      new Notice(`Review note not yet created: ${notePath}`);
      return;
    }
    await this.app.workspace.openLinkText(notePath, "", false);
  }

          escapeHtml(text        )         {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}

exports["AgentMeshCockpitView"] = AgentMeshCockpitView;
exports["AGENT_MESH_VIEW_TYPE"] = AGENT_MESH_VIEW_TYPE;

  },
  "src/views/codeblocks.ts": function(require, module, exports, __req) {
const { buildTokenHeatmap, computeMissionProgress, formatTokens } = __req("src/analytics.ts");
function renderBoardCodeblock(
  el             ,
  source        ,
  telemetry                  ,
  onOpenCockpit            ,
)       {
  el.empty();
  const wrapper = el.createDiv({ cls: "am-embed-card" });

  const filterStatus = parseKeyValue(source, "status");
  const missions = filterStatus
    ? telemetry.missions.filter((m) => m.status === filterStatus)
    : telemetry.missions;

  const header = wrapper.createDiv({ cls: "am-embed-head" });
  header.createSpan({ text: "AgentMesh Mission Board", cls: "am-embed-title" });
  const btn = header.createEl("button", { text: "Open Cockpit", cls: "am-btn am-btn-ghost am-btn-xs" });
  btn.addEventListener("click", onOpenCockpit);

  const list = wrapper.createDiv({ cls: "am-embed-list" });
  for (const m of missions) {
    const prog = computeMissionProgress(m);
    const row = list.createDiv({ cls: "am-embed-mission" });
    const top = row.createDiv({ cls: "am-progress-head" });
    top.createSpan({ text: `${m.id} · ${m.title}`, cls: "am-embed-mission-name" });
    top.createSpan({ text: `${prog.percent}%`, cls: "am-progress-pct" });
    const track = row.createDiv({ cls: "am-progress-track" });
    const fill = track.createDiv({ cls: "am-progress-fill" });
    fill.style.width = `${prog.percent}%`;
    row.createDiv({
      text: `Lead: ${m.leadAgentId.toUpperCase()} · ${prog.label} · ${formatTokens(m.totalTokens)} tokens`,
      cls: "am-foot-meta",
    });
  }
}
function renderCalendarCodeblock(
  el             ,
  source        ,
  telemetry                  ,
)       {
  el.empty();
  const wrapper = el.createDiv({ cls: "am-embed-card" });
  const agent = parseKeyValue(source, "agent") || "all";
  const summary = buildTokenHeatmap(telemetry.dailyTokens, agent);

  const header = wrapper.createDiv({ cls: "am-embed-head" });
  header.createSpan({
    text: `AgentMesh Token Heatmap (${agent === "all" ? "All Agents" : agent.toUpperCase()})`,
    cls: "am-embed-title",
  });
  header.createSpan({
    text: `${formatTokens(summary.totalTokens)} tokens · ${summary.streakDays}d streak`,
    cls: "am-foot-meta",
  });

  const grid = wrapper.createDiv({ cls: "am-heatmap-grid am-heatmap-compact" });
  for (const cell of summary.cells) {
    const box = grid.createDiv({ cls: `am-hm-cell am-hm-lvl-${cell.level}` });
    box.setAttr("title", `${cell.date}: ${formatTokens(cell.tokens)} tokens`);
  }
}

function parseKeyValue(source        , key        )         {
  const lines = source.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.+?)\s*$/);
    if (match && match[1].toLowerCase() === key.toLowerCase()) {
      return match[2].trim().toLowerCase();
    }
  }
  return "";
}

exports["renderBoardCodeblock"] = renderBoardCodeblock;
exports["renderCalendarCodeblock"] = renderCalendarCodeblock;

  }
  };
  const __cache = Object.create(null);
  function __req(id) {
    if (__cache[id]) return __cache[id].exports;
    const factory = __modules[id];
    if (!factory) throw new Error("Module not found in bundle: " + id);
    const mod = { exports: {} };
    __cache[id] = mod;
    factory(require, mod, mod.exports, __req);
    return mod.exports;
  }
  const __entry = __req("src/main.ts");
  module.exports = __entry && __entry.default ? __entry.default : __entry;
})();
