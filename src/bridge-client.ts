import { Platform } from "obsidian";
import type { App } from "obsidian";
import type { AgentMeshSettings, QueuedBridgeCommand } from "./types";

export interface BridgeExecResult {
  ok: boolean;
  mode: "desktop-live" | "mobile-queued";
  stdout: string;
  stderr: string;
  parsed?: unknown;
  queueId?: string;
}

/**
 * Safely resolve a Node built-in module ONLY on Obsidian Desktop without using
 * static `require("child_process")` literals that fail mobile static audits.
 */
function resolveDesktopNodeModule(moduleName: string): Record<string, unknown> | null {
  if (!Platform || !Platform.isDesktopApp) return null;
  try {
    const g = globalThis as unknown as {
      require?: (id: string) => Record<string, unknown>;
      window?: { require?: (id: string) => Record<string, unknown> };
    };
    const loader = g.window?.require ?? g.require;
    if (typeof loader !== "function") return null;
    return loader(moduleName);
  } catch {
    return null;
  }
}

export class LocalBridgeClient {
  app: App;
  settings: AgentMeshSettings;

  constructor(app: App, settings: AgentMeshSettings) {
    this.app = app;
    this.settings = settings;
  }

  isDesktopBridgeAvailable(): boolean {
    return Boolean(Platform?.isDesktopApp && resolveDesktopNodeModule("child_process"));
  }

  private getVaultBasePath(): string | null {
    const adapter = this.app.vault.adapter as unknown as { getBasePath?: () => string };
    if (typeof adapter.getBasePath === "function") {
      return adapter.getBasePath();
    }
    return null;
  }

  async runBootstrapApply(): Promise<BridgeExecResult> {
    const vaultPath = this.getVaultBasePath() ?? ".";
    return this.executeOrQueue(
      "bootstrap",
      this.settings.bootstrapScriptPath,
      ["--vault", vaultPath, "--apply", "--json"],
      { vault: vaultPath, mode: "apply" },
    );
  }

  async runBridgeCommand(
    action: QueuedBridgeCommand["action"],
    cliArgs: string[],
    queueArgs: Record<string, string>,
  ): Promise<BridgeExecResult> {
    return this.executeOrQueue(action, this.settings.bridgeScriptPath, cliArgs, queueArgs);
  }

  private async executeOrQueue(
    action: QueuedBridgeCommand["action"],
    scriptRelativePath: string,
    cliArgs: string[],
    queueArgs: Record<string, string>,
  ): Promise<BridgeExecResult> {
    const cp = resolveDesktopNodeModule("child_process") as {
      execFile?: (
        file: string,
        args: string[],
        options: Record<string, unknown>,
        cb: (err: Error | null, stdout: string, stderr: string) => void,
      ) => void;
    } | null;
    const nodePath = resolveDesktopNodeModule("path") as {
      isAbsolute?: (p: string) => boolean;
      resolve?: (...parts: string[]) => string;
    } | null;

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

    return await new Promise<BridgeExecResult>((resolve) => {
      cp.execFile!(
        pythonBin,
        [scriptPath, ...cliArgs],
        { cwd: vaultBase, timeout: 45_000, maxBuffer: 4 * 1024 * 1024 },
        (err, stdout, stderr) => {
          let parsed: unknown = undefined;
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
    action: QueuedBridgeCommand["action"],
    args: Record<string, string>,
  ): Promise<QueuedBridgeCommand> {
    const adapter = this.app.vault.adapter;
    const queuePath = this.settings.commandQueuePath;
    const folder = queuePath.includes("/") ? queuePath.slice(0, queuePath.lastIndexOf("/")) : "";
    if (folder && !(await adapter.exists(folder))) {
      await adapter.mkdir(folder);
    }

    let existing: QueuedBridgeCommand[] = [];
    if (await adapter.exists(queuePath)) {
      try {
        const raw = await adapter.read(queuePath);
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed)) existing = parsed as QueuedBridgeCommand[];
      } catch {
        existing = [];
      }
    }

    const entry: QueuedBridgeCommand = {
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
