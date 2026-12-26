/**
 * Zero-dependency TypeScript -> Obsidian CommonJS bundler powered by Node built-in
 * `module.stripTypeScriptTypes`. Requires ZERO npm installs and ZERO network access.
 *
 * Usage:
 *   node build.mjs
 *   node build.mjs --out-dir /path/to/vault/.obsidian/plugins/obsidian-agent-mesh
 */
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { stripTypeScriptTypes } from "node:module";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const FORBIDDEN_CDNS = [
  "cdn.jsdelivr.net",
  "unpkg.com",
  "cdnjs.cloudflare.com",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
  "ajax.googleapis.com",
  "chart.js",
  "quickchart.io",
  "api.qrserver.com",
];

function resolveLocalModule(fromFile, spec) {
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.js`,
    path.join(base, "index.ts"),
    path.join(base, "index.js"),
  ];
  for (const c of candidates) {
    if (fs.existsSync(c) && fs.statSync(c).isFile()) return c;
  }
  throw new Error(`Cannot resolve import "${spec}" from "${fromFile}"`);
}

function normalizeId(absPath) {
  return path.relative(__dirname, absPath).replace(/\\/g, "/");
}

function convertImportClause(clause) {
  const trimmed = clause.trim();
  const m = trimmed.match(/^\{([\s\S]*)\}$/);
  if (!m) return trimmed;
  const parts = m[1]
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)
    .filter((p) => !/^type\s+/.test(p))
    .map((p) => {
      const asMatch = p.match(/^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/);
      return asMatch ? `${asMatch[1]}: ${asMatch[2]}` : p;
    });
  return `{ ${parts.join(", ")} }`;
}

function transformModuleToCjs(absPath, rawTs) {
  let code = stripTypeScriptTypes(rawTs, { mode: "strip" });
  const deps = [];
  const exportBindings = [];

  const handleImportSpec = (spec) => {
    if (spec.startsWith(".")) {
      const resolved = resolveLocalModule(absPath, spec);
      const id = normalizeId(resolved);
      deps.push(resolved);
      return `__req(${JSON.stringify(id)})`;
    }
    return `require(${JSON.stringify(spec)})`;
  };

  // Named imports (possibly multiline)
  code = code.replace(
    /^\s*import\s+(\{[\s\S]*?\})\s+from\s+["']([^"']+)["']\s*;?/gm,
    (_full, clause, spec) => {
      const dest = convertImportClause(clause);
      if (dest === "{  }") return "";
      return `const ${dest} = ${handleImportSpec(spec)};`;
    },
  );

  // Namespace imports
  code = code.replace(
    /^\s*import\s+\*\s+as\s+([A-Za-z0-9_$]+)\s+from\s+["']([^"']+)["']\s*;?/gm,
    (_full, ns, spec) => `const ${ns} = ${handleImportSpec(spec)};`,
  );

  // Default imports
  code = code.replace(
    /^\s*import\s+([A-Za-z0-9_$]+)\s+from\s+["']([^"']+)["']\s*;?/gm,
    (_full, name, spec) =>
      `const ${name} = (${handleImportSpec(spec)}).default ?? ${handleImportSpec(spec)};`,
  );

  const leftoverImport = code.match(/^\s*import\s+[^"'\n]*["'][^"']+["']/m);
  if (leftoverImport) {
    throw new Error(`Unhandled import syntax in ${normalizeId(absPath)}: ${leftoverImport[0]}`);
  }

  // Exports
  code = code.replace(
    /^\s*export\s+default\s+class\s+([A-Za-z0-9_$]+)/gm,
    (_full, name) => {
      exportBindings.push(["default", name]);
      return `class ${name}`;
    },
  );
  code = code.replace(
    /^\s*export\s+default\s+(async\s+)?function\s+([A-Za-z0-9_$]+)/gm,
    (_full, asyncKw = "", name) => {
      exportBindings.push(["default", name]);
      return `${asyncKw}function ${name}`;
    },
  );
  code = code.replace(/^\s*export\s+default\s+/gm, "exports.default = ");

  code = code.replace(
    /^\s*export\s+(async\s+)?function\s+([A-Za-z0-9_$]+)/gm,
    (_full, asyncKw = "", name) => {
      exportBindings.push([name, name]);
      return `${asyncKw}function ${name}`;
    },
  );
  code = code.replace(
    /^\s*export\s+class\s+([A-Za-z0-9_$]+)/gm,
    (_full, name) => {
      exportBindings.push([name, name]);
      return `class ${name}`;
    },
  );
  code = code.replace(
    /^\s*export\s+(const|let|var)\s+([A-Za-z0-9_$]+)/gm,
    (_full, kw, name) => {
      exportBindings.push([name, name]);
      return `${kw} ${name}`;
    },
  );
  code = code.replace(/^\s*export\s+\{([\s\S]*?)\}\s*;?/gm, (_full, body) => {
    const items = body
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean)
      .filter((s) => !/^type\s+/.test(s));
    for (const item of items) {
      const asMatch = item.match(/^([A-Za-z0-9_$]+)\s+as\s+([A-Za-z0-9_$]+)$/);
      if (asMatch) exportBindings.push([asMatch[2], asMatch[1]]);
      else exportBindings.push([item, item]);
    }
    return "";
  });

  const leftoverExport = code.match(/^\s*export\s+/m);
  if (leftoverExport) {
    throw new Error(
      `Unhandled export syntax in ${normalizeId(absPath)}: ${code.slice(leftoverExport.index, leftoverExport.index + 80)}`,
    );
  }

  const trailer = exportBindings
    .map(([expName, localName]) => `exports[${JSON.stringify(expName)}] = ${localName};`)
    .join("\n");

  return {
    id: normalizeId(absPath),
    code: `${code}\n${trailer}\n`,
    deps,
  };
}

function parseOutDirArg(argv) {
  const idx = argv.indexOf("--out-dir");
  if (idx !== -1 && argv[idx + 1]) {
    return path.resolve(argv[idx + 1]);
  }
  return null;
}

export function buildPlugin(outDir = null) {
  const entryPath = path.join(__dirname, "src", "main.ts");
  const manifestPath = path.join(__dirname, "manifest.json");
  const stylesPath = path.join(__dirname, "styles.css");

  const visited = new Map();
  const queue = [entryPath];
  while (queue.length > 0) {
    const current = queue.shift();
    const id = normalizeId(current);
    if (visited.has(id)) continue;
    const raw = fs.readFileSync(current, "utf-8");
    const mod = transformModuleToCjs(current, raw);
    visited.set(id, mod);
    for (const dep of mod.deps) {
      if (!visited.has(normalizeId(dep))) queue.push(dep);
    }
  }

  const entryId = normalizeId(entryPath);
  const moduleEntries = [];
  for (const [id, mod] of visited.entries()) {
    moduleEntries.push(
      `  ${JSON.stringify(id)}: function(require, module, exports, __req) {\n${mod.code}\n  }`,
    );
  }

  const bundle = `/* AgentMesh — Multi-Agent Orchestrator for Obsidian | Offline-first (isDesktopOnly: false) */
"use strict";
(function () {
  const __modules = {
${moduleEntries.join(",\n")}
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
  const __entry = __req(${JSON.stringify(entryId)});
  module.exports = __entry && __entry.default ? __entry.default : __entry;
})();
`;

  // Syntax check
  new vm.Script(bundle, { filename: "obsidian-agent-mesh/main.js" });

  // Offline & mobile safety static audit
  for (const bad of FORBIDDEN_CDNS) {
    if (bundle.toLowerCase().includes(bad)) {
      throw new Error(`[AUDIT FAIL] Forbidden CDN reference "${bad}" found in main.js`);
    }
  }
  const codeNoComments = bundle
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
  const staticNodeReq = codeNoComments.match(
    /\brequire\(\s*["'](fs|os|path|child_process|electron|http|https|net)["']\s*\)/,
  );
  if (staticNodeReq) {
    throw new Error(
      `[AUDIT FAIL] Unsafe static require("${staticNodeReq[1]}") found in main.js (breaks Obsidian Mobile)`,
    );
  }

  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf-8"));
  if (manifest.id !== "obsidian-agent-mesh") {
    throw new Error(`manifest.id mismatch: ${manifest.id}`);
  }
  if (manifest.isDesktopOnly !== false) {
    throw new Error(`obsidian-agent-mesh must keep isDesktopOnly: false`);
  }

  const rootMainPath = path.join(__dirname, "main.js");
  fs.writeFileSync(rootMainPath, bundle, "utf-8");

  if (outDir) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.copyFileSync(rootMainPath, path.join(outDir, "main.js"));
    fs.copyFileSync(manifestPath, path.join(outDir, "manifest.json"));
    fs.copyFileSync(stylesPath, path.join(outDir, "styles.css"));
  }

  const mainBytes = fs.statSync(rootMainPath).size;
  const cssBytes = fs.existsSync(stylesPath) ? fs.statSync(stylesPath).size : 0;
  console.log(
    `[OK] obsidian-agent-mesh v${manifest.version} | ${visited.size} modules | main.js=${mainBytes} B | styles.css=${cssBytes} B${outDir ? ` -> ${outDir}` : ""}`,
  );
  return { modules: visited.size, mainBytes, cssBytes };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  buildPlugin(parseOutDirArg(process.argv.slice(2)));
}
