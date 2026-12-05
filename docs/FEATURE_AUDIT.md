# OpenCrewBot 2.0 — Feature Audit & Live vs. Simulated Matrix

## 1. Original OpenCrewBot vs. Extended OpenCrewBot 2.0 Comparison

| Capability Area | Original `Studio1-OSS/OpenCrewBot` | Extended `OpenCrewBot 2.0` (This Submission) |
|---|---|---|
| **Orchestration** | Direct DM or basic room responder queue (`@mention` depth 2) | **Module A Chief of Staff (`orchestrator.ts`):** NL goal decomposition into parallel/sequential DAG, dependency waves, monitoring & consolidated deliverables |
| **Agent Creation** | Manual form drawer (`NewBotDrawer`) | **Module B NL Agent Factory (`agent-factory.ts`):** Natural-language creation with generated role, skills, instructions, memory scope, permission level, output format + **8 seeded MeetUniversity specialists** |
| **Multi-Agent Rooms** | Basic catch-up chat room (`Studio`) | **Module C + MeetUniversity 4+ Rooms:** Parallel/sequential collaboration, Chief of Staff broadcasts, task handoffs, loop-depth protection |
| **Task Execution Engine** | None (single chat turn only) | **Module D (`orchestrator.ts` + LibSQL `task_runs`):** Persistent task IDs, dependencies, retries, cancel, timeout, interrupt & adapt, restart recovery & history |
| **Memory Architecture** | Single per-bot `MEMORY.md` (`memory-files.ts`) | **Module E:** Scoped Markdown memory (`bot`, `room`, `project`, `user` preferences), editable UI Memory Manager, restart persistence & provenance ledger (`what`, `when`, `why`) |
| **Skills & Tools** | Web search (Tavily optional), QuickJS code mode, Browserbase (optional) | **Module F (`skills.ts` + `integrations-local.ts`):** 8+ built-in reusable skills + custom skill creation, CSV/Spreadsheet analyzer, GitHub Repo Inspector, Web Extractor, Workspace Artifact Writer |
| **Approvals & Permissions** | 2 modes (`ask` / `full`) per chat tool call | **Module G (`approvals.ts`):** 3 modes (`ask`, `controlled`, `full`), dedicated Approval Centre UI, previews, strict execution blocking on `reject`, security audit logs |
| **Integrations** | Composio (key required) & MCP connectors | **Module H:** Live GitHub REST Inspector, Live CSV Business Analyzer, Live Public Web Fetch + Workspace Exporter, MCP support, and clearly labeled Simulated/Dry-Run Email/Slack/Notion |
| **Scheduled Workflows** | None | **Module I (`scheduler.ts`):** Recurring interval workflows, manual trigger, pause/resume, full run history & failure tracking |
| **Model Routing** | Hardcoded `nebius/<model>` or scripted mock | **Module J (`models.ts`, `runtime.ts`):** Local **Ollama (`qwen3:4b`)**, OpenAI, Anthropic, Gemini, Nebius, task-based routing, fallback chains, token/cost tracking, and Mock mode |

---

## 2. Explicit List of Live vs. Mocked / Simulated Features

| Feature / Integration | Status | Notes |
|---|---|---|
| Local LLM Reasoning (`Ollama qwen3:4b` at `127.0.0.1:11434`) | **LIVE** (when Ollama runs) | Zero cost local inference used across chat, Chief of Staff planning, and Agent Factory |
| Hosted LLMs (`Nebius`, `OpenAI`, `Anthropic`, `Gemini`) | **LIVE** (when API key set) | Automatically bypassed via fallback chain if key is absent |
| Scripted Mock Model (`mock/scripted`) | **SIMULATED (Explicit)** | Used when `OPENCREWBOT_MOCK=true` or no LLM backend is reachable; labeled `simulated: true` |
| GitHub Repository Inspector (`api.github.com`) | **LIVE** | Fetches live repo metadata, stars, open issues, recent commits, and root files |
| CSV / Spreadsheet Business Analyzer | **LIVE** | Computes real funnel totals, conversion %, bottlenecks, and revenue by product line |
| Public Web Page Extractor & Deliverable Writer | **LIVE** | Fetches public websites over HTTP and persists `.md` reports in `data/outputs/` |
| LibSQL Persistent DB & Markdown Memory Files | **LIVE** | All bots, rooms, tasks, approvals, schedules, memory & provenance persist across restarts |
| External Email / Slack / Notion Dispatch (without `COMPOSIO_API_KEY`) | **SIMULATED (Audited)** | Requires human approval; approved dispatches log safely as `[Simulated Delivery]` |
| Browserbase Cloud Browser / Tavily Web Search | **OPTIONAL LIVE / KEY-GATED** | Active when `BROWSERBASE_API_KEY` or `TAVILY_API_KEY` is provided in `.env` |

---

## 3. Known Limitations & Scope Notes

- **External OAuth Channels (Gmail / Slack / Notion):** Without a `COMPOSIO_API_KEY` and connected OAuth integration, external dispatch actions pause in the Approval Centre and execute into an audited `[Simulated Delivery]` log rather than sending real outbound emails or Slack messages.
- **Public GitHub Rate Limits:** The live GitHub Repository Inspector runs cleanly without authentication up to GitHub's unauthenticated rate limit (60 requests/hr); adding `GITHUB_TOKEN` in `.env` lifts limits to 5,000 requests/hr and unlocks private repo reads.
- **Local CPU Ollama Throughput:** Running local `qwen3:4b` on CPU averages ~20–60s per reasoning step depending on hardware cores; hosted keys (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `NEBIUS_API_KEY`) can be enabled per-agent for sub-second responses.
- **File Uploads:** Tabular CSV analysis supports direct file paste and dataset editing in the UI alongside the pre-loaded MeetUniversity dataset (`data/outputs/meetuniversity_sample_sales.csv`).
