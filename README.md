# ⚡ GridMesh — Open Agentic Energy Web

**GridMesh** is a browser-native, publicly accessible **Open Agentic Website** built for the **Open Agentic Web Challenge** (Cognizant AI Lab × Mozilla × MIT Media Lab NANDA × AWS). It turns a community solar microgrid and EV charging hub into an open, discoverable 3-agent network that runs directly in the browser with zero backend lock-in.

## Conformance to the Worldwide Agentic Web MVP Spec
- `agent-network.json`: Publicly accessible manifest describing the 3-agent network (`coordinator`, `tariff_negotiator`, `battery_dispatch`), tools, and capabilities.
- `runtime.js`: Pure ES-module browser runtime supporting both **Zero-Key Deterministic Local Mode** (instant 1-click judging) and optional **BYO LLM / Mozilla Otari** OpenAI-compatible endpoints (keys stay in browser memory only).
- `index.html`: Live interactive microgrid UI where users and agents inspect solar surplus, book lowest-carbon EV charging slots, schedule V2G peak exports, and inspect real-time multi-agent tool traces.
- `bridge/index.html`: Cross-origin `postMessage` bridge allowing external Open Agentic Websites and personal AI agents to discover (`DISCOVER`) and invoke (`INVOKE`) GridMesh programmatically.
- `test/spec.test.js`: Reusable zero-dependency conformance test suite (`npm test`).

## Run Locally & Verify
```bash
npm test
python3 -m http.server 8080
```
Then open `http://127.0.0.1:8080/`.

## License
MIT License — Copyright (c) 2026 Piyush Kumar
