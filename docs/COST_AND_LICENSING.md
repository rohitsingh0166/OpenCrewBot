# Cost, Dependencies & Licensing Statement

## 1. Upstream MIT Attribution
- **Original Repository:** `Studio1-OSS/OpenCrewBot`
- **License:** **MIT License** (preserved verbatim in `LICENSE`)

## 2. Dependency & Model License Inventory

| Component / Dependency | Purpose | License | Runtime Cost |
|---|---|---|---|
| **Next.js / React / Tailwind CSS** | Web application framework & UI styling | MIT | $0.00 |
| **Mastra (`@mastra/core`, `libsql`, `memory`, `mcp`, `quickjs`)** | Agent runtime, tool sandboxing & MCP | Apache-2.0 / MIT | $0.00 |
| **LibSQL (`@libsql/client`)** | Local SQLite-compatible embedded storage | MIT | $0.00 |
| **Lucide Icons / Clsx / Zod** | UI icons, styling helpers & schema validation | ISC / MIT | $0.00 |
| **Ollama (Localhost)** | Local open-weight model runtime | MIT | **$0.00** |
| **Qwen3 (`qwen3:4b`)** | Default local reasoning/planning LLM | Apache-2.0 | **$0.00** |
| **GitHub REST API / Public Web Fetch / CSV Parser** | Repo inspection, web extraction & analytics | Built-in HTTP/Node | **$0.00** |
| **Optional Cloud Providers (Nebius / OpenAI / Anthropic / Gemini / Composio / Tavily / Browserbase)** | Optional hosted upgrades via `.env` | Commercial APIs | Pay-per-use only if configured |

## 3. Cost Breakdown Summary
- **Default Local Development & Demo Mode:** **$0.00** (powered by local Ollama `qwen3:4b` + LibSQL + local CSV/GitHub/Web tools + built-in Mock mode).
- **Token & Spend Tracking:** Tracked per turn and per task step in the **Models & Costs** ledger inside `Workforce Hub 2.0`.

## 4. Known Limitations
1. Real external email/Slack/Notion delivery requires configuring `COMPOSIO_API_KEY` or an MCP server; without it, approval-gated actions execute safely in audited dry-run simulation mode (`simulated: true`).
2. Local Ollama CPU inference latency (~5–20s per step on dual-core CPUs) depends on host hardware; automated fallbacks handle timeouts cleanly.
