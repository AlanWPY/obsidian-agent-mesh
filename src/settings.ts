import { PluginSettingTab, Setting } from "obsidian";
import type { App } from "obsidian";
import type { AgentMeshSettings } from "./types";

export const DEFAULT_SETTINGS: AgentMeshSettings = {
  telemetryPath: ".agentmesh/telemetry.json",
  commandQueuePath: ".agentmesh/command_queue.json",
  bridgeScriptPath: ".obsidian/plugins/obsidian-agent-mesh/bridge/agent_mesh_bridge.py",
  bootstrapScriptPath: ".obsidian/plugins/obsidian-agent-mesh/bridge/bootstrap_agent_mesh.py",
  pythonExecutable: "python",
  autoRefreshSeconds: 15,
  proactiveDelegation: true,
  defaultTab: "missions",
};

export interface SettingsHostPlugin {
  settings: AgentMeshSettings;
  saveSettings(): Promise<void>;
  refreshAllViews(): Promise<void>;
}

export class AgentMeshSettingTab extends PluginSettingTab {
  plugin: SettingsHostPlugin;

  constructor(app: App, plugin: SettingsHostPlugin) {
    super(app, plugin as never);
    this.plugin = plugin;
  }

  display(): void {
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
