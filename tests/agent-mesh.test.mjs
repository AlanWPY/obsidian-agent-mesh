import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

import {
  buildSessionDispatchArgs,
  buildTokenHeatmap,
  computeMissionProgress,
  formatDuration,
  formatTokens,
  parseDiscoveryAgents,
  selectCollaboratorForDelegation,
  validateTelemetryPayload,
} from "../src/analytics.ts";
import { createDemoTelemetry } from "../src/mock-data.ts";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");

test("computeMissionProgress computes dynamic weighted progress from tasks and reviews", () => {
  const demo = createDemoTelemetry();
  // MSN-001: 2 completed+audited (2.0), 1 completed unaudited (0.85), 2 pending = 2.85/5 = 0.57
  // Reviews: 1 approved / 2 total = 0.5
  // Weighted: 0.57*0.75 + 0.5*0.25 = 0.4275 + 0.125 = 0.5525 => 55%
  const p1 = computeMissionProgress(demo.missions[0]);
  assert.equal(p1.completedTasks, 3);
  assert.equal(p1.totalTasks, 5);
  assert.equal(p1.approvedReviews, 1);
  assert.equal(p1.totalReviews, 2);
  assert.equal(p1.percent, 55);

  // MSN-002: 3 completed+audited (3.0), 1 completed unaudited (0.85) = 3.85/4 = 0.9625
  // Reviews: 2/2 = 1.0 -> 0.9625*0.75 + 0.25 = 0.971875 => 97%
  const p2 = computeMissionProgress(demo.missions[1]);
  assert.equal(p2.percent, 97);
});

test("buildTokenHeatmap computes levels, streaks, peaks, and per-agent filters", () => {
  const demo = createDemoTelemetry();
  const allSummary = buildTokenHeatmap(demo.dailyTokens, "all");
  assert.equal(allSummary.cells.length, 91);
  assert.ok(allSummary.totalTokens > 0);
  assert.ok(allSummary.activeDays > 50);
  assert.ok(allSummary.peakDay !== null);
  assert.equal(allSummary.last14Days.length, 14);
  assert.ok(allSummary.cells.every((c) => c.level >= 0 && c.level <= 4));

  const claudeSummary = buildTokenHeatmap(demo.dailyTokens, "claude");
  assert.ok(claudeSummary.totalTokens > 0);
  assert.ok(claudeSummary.totalTokens < allSummary.totalTokens);

  const missingSummary = buildTokenHeatmap(demo.dailyTokens, "nonexistent");
  assert.equal(missingSummary.totalTokens, 0);
  assert.equal(missingSummary.activeDays, 0);
  assert.equal(missingSummary.streakDays, 0);
});

test("parseDiscoveryAgents normalizes snake_case and camelCase discovery payloads", () => {
  const parsed = parseDiscoveryAgents({
    agents: [
      {
        id: "codex",
        name: "Codex CLI",
        cli_command: "codex",
        installed: true,
        version: "0.42.0",
        binary_path: "/usr/local/bin/codex",
        skill_installed: true,
        resumable_sessions: 4,
        total_tokens: 95000,
        capabilities: ["systems-code"],
      },
      {
        id: "cursor",
        name: "Cursor CLI",
        installed: false,
      },
    ],
  });

  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].cliCommand, "codex");
  assert.equal(parsed[0].skillInstalled, true);
  assert.equal(parsed[0].resumableSessions, 4);
  assert.equal(parsed[0].status, "idle");
  assert.equal(parsed[1].status, "offline");
});

test("buildSessionDispatchArgs & selectCollaboratorForDelegation route cleanly", () => {
  const args = buildSessionDispatchArgs({
    agentId: "Codex",
    sessionId: "cdx-1234",
    prompt: "Run verification suite",
  });
  assert.deepEqual(args, [
    "send",
    "--agent",
    "codex",
    "--session",
    "cdx-1234",
    "--message",
    "Run verification suite",
    "--json",
  ]);

  assert.throws(() =>
    buildSessionDispatchArgs({ agentId: "", sessionId: "x", prompt: "hi" }),
  );

  const demo = createDemoTelemetry();
  const target = selectCollaboratorForDelegation(
    demo.missions[0],
    demo.agents,
    demo.sessions,
  );
  assert.ok(target !== null);
  assert.notEqual(target.agentId, demo.missions[0].leadAgentId);
  assert.ok(target.sessionId.length > 0);
  assert.ok(target.taskTitle.length > 0);
});

test("formatting helpers and telemetry validator work as expected", () => {
  assert.equal(formatTokens(0), "0");
  assert.equal(formatTokens(850), "850");
  assert.equal(formatTokens(14500), "14.5K");
  assert.equal(formatTokens(2_450_000), "2.45M");

  assert.equal(formatDuration(45), "45s");
  assert.equal(formatDuration(862), "14m 22s");
  assert.equal(formatDuration(3720), "1h 2m");

  const valid = validateTelemetryPayload(createDemoTelemetry());
  assert.ok(valid !== null);
  assert.equal(valid.missions.length, 3);
  assert.equal(validateTelemetryPayload({ bad: true }), null);
});

test("compiled main.js loads cleanly in a mock Obsidian runtime and executes onload()", async () => {
  const mainJsPath = path.join(REPO_ROOT, "main.js");
  assert.ok(fs.existsSync(mainJsPath), "main.js must exist before running runtime test");
  const code = fs.readFileSync(mainJsPath, "utf-8");

  const registeredViews = [];
  const registeredRibbonIcons = [];
  const registeredCommands = [];
  const registeredCodeblocks = [];
  const registeredSettingTabs = [];
  const mockFiles = new Map();

  class MockPlugin {
    constructor(app, manifest) {
      this.app = app;
      this.manifest = manifest;
    }
    registerView(type, factory) {
      registeredViews.push({ type, factory });
    }
    addRibbonIcon(icon, title, cb) {
      registeredRibbonIcons.push({ icon, title, cb });
    }
    addCommand(cmd) {
      registeredCommands.push(cmd);
    }
    registerMarkdownCodeBlockProcessor(lang, handler) {
      registeredCodeblocks.push({ lang, handler });
    }
    addSettingTab(tab) {
      registeredSettingTabs.push(tab);
    }
    registerInterval(id) {
      return id;
    }
    async loadData() {
      return { autoRefreshSeconds: 0 };
    }
    async saveData() {}
  }

  class MockItemView {
    constructor(leaf) {
      this.leaf = leaf;
      this.contentEl = createMockEl("div");
    }
  }

  class MockPluginSettingTab {
    constructor(app, plugin) {
      this.app = app;
      this.plugin = plugin;
      this.containerEl = createMockEl("div");
    }
  }

  class MockSetting {
    constructor() {}
    setName() { return this; }
    setDesc() { return this; }
    addText(cb) {
      cb({ setPlaceholder() { return this; }, setValue() { return this; }, onChange() { return this; } });
      return this;
    }
    addToggle(cb) {
      cb({ setValue() { return this; }, onChange() { return this; } });
      return this;
    }
  }

  class MockNotice {
    constructor(msg) {
      this.msg = msg;
    }
  }

  function createMockEl(tag) {
    const children = [];
    const attrs = new Map();
    const classes = new Set();
    const listeners = new Map();
    const el = {
      tag,
      text: "",
      value: "",
      innerHTML: "",
      style: {},
      children,
      empty() { children.length = 0; },
      addClass(cls) { classes.add(cls); },
      setAttr(k, v) { attrs.set(k, v); },
      addEventListener(evt, fn) { listeners.set(evt, fn); },
      createDiv(opts = {}) {
        const c = createMockEl("div");
        if (opts.text) c.text = opts.text;
        if (opts.cls) c.addClass(opts.cls);
        children.push(c);
        return c;
      },
      createSpan(opts = {}) {
        const c = createMockEl("span");
        if (opts.text) c.text = opts.text;
        if (opts.cls) c.addClass(opts.cls);
        children.push(c);
        return c;
      },
      createEl(childTag, opts = {}) {
        const c = createMockEl(childTag);
        if (opts.text) c.text = opts.text;
        if (opts.cls) c.addClass(opts.cls);
        if (opts.value) c.value = opts.value;
        children.push(c);
        return c;
      },
    };
    return el;
  }

  const mockObsidian = {
    Plugin: MockPlugin,
    ItemView: MockItemView,
    PluginSettingTab: MockPluginSettingTab,
    Setting: MockSetting,
    Notice: MockNotice,
    Platform: { isDesktopApp: false, isMobileApp: true },
  };

  const sandbox = {
    module: { exports: {} },
    exports: {},
    require: (id) => {
      if (id === "obsidian") return mockObsidian;
      throw new Error(`Unexpected runtime require("${id}")`);
    },
    globalThis,
    setInterval,
    clearInterval,
    console,
  };

  vm.runInNewContext(code, sandbox, { filename: "obsidian-agent-mesh/main.js" });
  const PluginClass = sandbox.module.exports;
  assert.equal(typeof PluginClass, "function");

  const mockApp = {
    vault: {
      adapter: {
        async exists(p) { return mockFiles.has(p); },
        async read(p) { return mockFiles.get(p); },
        async write(p, content) { mockFiles.set(p, content); },
        async mkdir() {},
      },
    },
    workspace: {
      getLeavesOfType() { return []; },
      getLeaf() {
        return {
          view: null,
          async setViewState() {},
        };
      },
      revealLeaf() {},
      async openLinkText() {},
    },
  };

  const manifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, "manifest.json"), "utf-8"));
  const instance = new PluginClass(mockApp, manifest);
  await instance.onload();

  assert.equal(registeredViews.length, 1);
  assert.equal(registeredViews[0].type, "agent-mesh-cockpit-view");
  assert.equal(registeredRibbonIcons.length, 1);
  assert.equal(registeredCommands.length, 3);
  assert.deepEqual(
    registeredCodeblocks.map((c) => c.lang).sort(),
    ["agent-mesh-board", "agent-mesh-calendar"],
  );
  assert.equal(registeredSettingTabs.length, 1);

  // Render the cockpit view across all 4 tabs in mock DOM
  const view = registeredViews[0].factory({});
  await view.onOpen();
  for (const tab of ["missions", "fleet", "calendar", "console"]) {
    view.setTab(tab);
    assert.ok(view.contentEl.children.length > 0, `Tab ${tab} should render DOM nodes`);
  }

  // Test mobile queue mode fallback when executing bootstrap on mobile
  const bootRes = await instance.bridge.runBootstrapApply();
  assert.equal(bootRes.ok, true);
  assert.equal(bootRes.mode, "mobile-queued");
  assert.ok(mockFiles.has(".agentmesh/command_queue.json"));

  // Render codeblocks
  const boardEl = createMockEl("div");
  registeredCodeblocks.find((c) => c.lang === "agent-mesh-board").handler("status: active", boardEl);
  assert.ok(boardEl.children.length > 0);

  const calEl = createMockEl("div");
  registeredCodeblocks.find((c) => c.lang === "agent-mesh-calendar").handler("agent: claude", calEl);
  assert.ok(calEl.children.length > 0);

  instance.onunload();
});
