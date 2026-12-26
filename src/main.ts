import { Notice, Plugin } from "obsidian";
import { validateTelemetryPayload } from "./analytics";
import { LocalBridgeClient } from "./bridge-client";
import { applySidebarCalendarTint } from "./calendar-tinter";
import { createDemoTelemetry } from "./mock-data";
import { AgentMeshSettingTab, DEFAULT_SETTINGS } from "./settings";
import type { AgentMeshSettings, TelemetryPayload } from "./types";
import { AGENT_MESH_VIEW_TYPE, AgentMeshCockpitView } from "./views/cockpit-view";
import { renderBoardCodeblock, renderCalendarCodeblock } from "./views/codeblocks";

export default class AgentMeshPlugin extends Plugin {
  settings: AgentMeshSettings;
  bridge: LocalBridgeClient;
  telemetry: TelemetryPayload;
  private refreshTimerId: number | null;
  private calendarObserver: MutationObserver | null;

  constructor(app: Plugin["app"], manifest: Plugin["manifest"]) {
    super(app, manifest);
    this.settings = { ...DEFAULT_SETTINGS };
    this.telemetry = createDemoTelemetry();
    this.bridge = new LocalBridgeClient(app, this.settings);
    this.refreshTimerId = null;
    this.calendarObserver = null;
  }

  async onload(): Promise<void> {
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

  onunload(): void {
    if (this.refreshTimerId !== null) {
      globalThis.clearInterval(this.refreshTimerId);
      this.refreshTimerId = null;
    }
    if (this.calendarObserver) {
      this.calendarObserver.disconnect();
      this.calendarObserver = null;
    }
  }

  async loadSettings(): Promise<void> {
    const saved = await this.loadData();
    this.settings = Object.assign({}, DEFAULT_SETTINGS, saved ?? {});
  }

  async saveSettings(): Promise<void> {
    await this.saveData(this.settings);
    this.bridge = new LocalBridgeClient(this.app, this.settings);
    this.setupAutoRefresh();
  }

  getTelemetry(): TelemetryPayload {
    return this.telemetry;
  }

  appendConsoleLog(entry: TelemetryPayload["consoleLogs"][number]): void {
    this.telemetry.consoleLogs = [entry, ...this.telemetry.consoleLogs].slice(0, 60);
  }

  async reloadTelemetry(): Promise<TelemetryPayload> {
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

  async refreshAllViews(): Promise<void> {
    const leaves = this.app.workspace.getLeavesOfType(AGENT_MESH_VIEW_TYPE);
    for (const leaf of leaves) {
      const view = leaf.view as unknown as { render?: () => void };
      if (typeof view?.render === "function") {
        view.render();
      }
    }
    applySidebarCalendarTint(this.telemetry.dailyTokens);
  }

  private setupCalendarSidebarTinter(): void {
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
    tab?: "missions" | "fleet" | "calendar" | "console",
  ): Promise<void> {
    const { workspace } = this.app;
    let leaf = workspace.getLeavesOfType(AGENT_MESH_VIEW_TYPE)[0];
    if (!leaf) {
      leaf = workspace.getLeaf(true);
      await leaf.setViewState({ type: AGENT_MESH_VIEW_TYPE, active: true });
    }
    workspace.revealLeaf(leaf);
    if (tab) {
      const view = leaf.view as unknown as AgentMeshCockpitView;
      if (typeof view?.setTab === "function") {
        view.setTab(tab);
      }
    }
  }

  private setupAutoRefresh(): void {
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
