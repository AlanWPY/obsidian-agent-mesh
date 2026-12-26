import { buildTokenHeatmap, formatTokens } from "./analytics";
import type { DailyTokenRecord } from "./types";

const MONTH_MAP: Record<string, number> = {
  jan: 1, january: 1, feb: 2, february: 2, mar: 3, march: 3,
  apr: 4, april: 4, may: 5, jun: 6, june: 6, jul: 7, july: 7,
  aug: 8, august: 8, sep: 9, sept: 9, september: 9, oct: 10, october: 10,
  nov: 11, november: 11, dec: 12, december: 12,
};

export function parseSidebarMonthHeader(text: string): { year: number; month: number } | null {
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

function toYmd(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Progressively enhances Obsidian's popular `calendar` / `calendar-beta` sidebar plugin
 * by tinting each day cell in GitHub-style intensity levels based on multi-agent daily tokens.
 */
export function applySidebarCalendarTint(records: DailyTokenRecord[]): number {
  if (typeof document === "undefined") return 0;
  const containers = Array.from(
    document.querySelectorAll<HTMLElement>('#calendar-container, .workspace-leaf-content[data-type="calendar"]'),
  );
  if (containers.length === 0) return 0;

  const summary = buildTokenHeatmap(records, "all");
  const byDate = new Map(summary.cells.map((c) => [c.date, c]));
  let tinted = 0;

  for (const root of containers) {
    const titleEl = root.querySelector<HTMLElement>(".title, .month, .year, h2, h3");
    const ym = titleEl ? parseSidebarMonthHeader(titleEl.textContent || "") : null;
    if (!ym) continue;

    const days = Array.from(root.querySelectorAll<HTMLElement>(".day"));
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
