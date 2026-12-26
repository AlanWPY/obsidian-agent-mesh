# Contributing to AgentMesh

Thanks for contributing to **AgentMesh — Multi-Agent Orchestrator for Obsidian**!

## Development Quick Start

1. **Zero `npm install` build** (Node.js >= 22.18):
   ```bash
   node build.mjs
   ```
2. **Run all tests** (Node + Python stdlib):
   ```bash
   node --test tests/agent-mesh.test.mjs
   python -m unittest discover -s tests -p "test_*.py" -v
   ```

## Engineering Guidelines

- Keep `manifest.json` `"isDesktopOnly": false` — never introduce static top-level `require("fs" | "child_process" | ...)` in `src/`. Use safe dynamic lookup in `src/bridge-client.ts` with graceful Mobile fallback.
- Keep `bridge/*.py` 100% Python 3.9+ standard library (zero external `pip` dependencies).
- Never add external CDN URLs to `styles.css` or bundled `main.js`.
- Add unit tests for new agent adapters or telemetry parsers in `tests/`.
