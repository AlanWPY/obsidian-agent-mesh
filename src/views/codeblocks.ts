import {
  buildTokenHeatmap,
  computeMissionProgress,
  formatTokens,
} from "../analytics";
import type { TelemetryPayload } from "../types";

export function renderBoardCodeblock(
  el: HTMLElement,
  source: string,
  telemetry: TelemetryPayload,
  onOpenCockpit: () => void,
): void {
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

export function renderCalendarCodeblock(
  el: HTMLElement,
  source: string,
  telemetry: TelemetryPayload,
): void {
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

function parseKeyValue(source: string, key: string): string {
  const lines = source.split(/\r?\n/);
  for (const line of lines) {
    const match = line.match(/^\s*([a-zA-Z0-9_-]+)\s*:\s*(.+?)\s*$/);
    if (match && match[1].toLowerCase() === key.toLowerCase()) {
      return match[2].trim().toLowerCase();
    }
  }
  return "";
}
