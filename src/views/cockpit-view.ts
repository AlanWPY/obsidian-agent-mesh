import { ItemView, Notice } from "obsidian";
import type { WorkspaceLeaf } from "obsidian";
import {
  buildSessionDispatchArgs,
  buildTokenHeatmap,
  computeMissionProgress,
  formatDuration,
  formatTokens,
  selectCollaboratorForDelegation,
} from "../analytics";
import type { LocalBridgeClient } from "../bridge-client";
import type {
  AgentMeshSettings,
  Mission,
  TelemetryPayload,
} from "../types";

export const AGENT_MESH_VIEW_TYPE = "agent-mesh-cockpit-view";

export interface CockpitHostPlugin {
  settings: AgentMeshSettings;
  bridge: LocalBridgeClient;
  getTelemetry(): TelemetryPayload;
  reloadTelemetry(): Promise<TelemetryPayload>;
  appendConsoleLog(entry: TelemetryPayload["consoleLogs"][number]): void;
}

export class AgentMeshCockpitView extends ItemView {
  plugin: CockpitHostPlugin;
  activeTab: "missions" | "fleet" | "calendar" | "console";
  selectedMissionId: string | null;
  selectedHeatmapAgent: string;
  consoleDraftPrompt: string;
  consoleTargetSessionId: string;
  composerOpen: boolean;
  draftMode: "solo" | "collab";
  draftTitle: string;
  draftCategory: string;
  draftLeadId: string;
  draftCollabIds: string[];
  draftSessionId: string;
  draftPrompt: string;
  draftReadonly: boolean;

  constructor(leaf: WorkspaceLeaf, plugin: CockpitHostPlugin) {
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

  getViewType(): string {
    return AGENT_MESH_VIEW_TYPE;
  }

  getDisplayText(): string {
    return "AgentMesh Cockpit";
  }

  getIcon(): string {
    return "network";
  }

  async onOpen(): Promise<void> {
    await this.plugin.reloadTelemetry();
    this.render();
  }

  async onClose(): Promise<void> {
    this.contentEl.empty();
  }

  setTab(tab: "missions" | "fleet" | "calendar" | "console"): void {
    this.activeTab = tab;
    this.render();
  }

  render(): void {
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
    const tabs: Array<{ id: AgentMeshCockpitView["activeTab"]; label: string }> = [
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

  private renderKpiStrip(container: HTMLElement, data: TelemetryPayload): void {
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

  private renderMissionsTab(container: HTMLElement, data: TelemetryPayload): void {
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

  private renderMissionInspector(
    container: HTMLElement,
    mission: Mission,
    data: TelemetryPayload,
  ): void {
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

  private renderFleetTab(container: HTMLElement, data: TelemetryPayload): void {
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

  private renderCalendarTab(container: HTMLElement, data: TelemetryPayload): void {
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

  private renderConsoleTab(container: HTMLElement, data: TelemetryPayload): void {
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

  private renderMissionComposer(container: HTMLElement, data: TelemetryPayload): void {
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
    ] as const) {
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

  private async handleSubmitComposer(data: TelemetryPayload): Promise<void> {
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

  private async handleAutoOrchestrate(): Promise<void> {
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

  private async handleAutoSetup(): Promise<void> {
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

  private async handleReadOutput(agentId: string, sessionId: string, agentName: string): Promise<void> {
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

  private async handleProactiveDelegate(mission: Mission, data: TelemetryPayload): Promise<void> {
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

  private async handleConsoleDispatch(): Promise<void> {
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

  private async openVaultNote(notePath: string): Promise<void> {
    const exists = await this.app.vault.adapter.exists(notePath);
    if (!exists) {
      new Notice(`Review note not yet created: ${notePath}`);
      return;
    }
    await this.app.workspace.openLinkText(notePath, "", false);
  }

  private escapeHtml(text: string): string {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
}
