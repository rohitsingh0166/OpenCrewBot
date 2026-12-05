# OpenCrewBot 2.0 — Technical Architecture

## 1. System Overview
OpenCrewBot 2.0 extends the MIT-licensed OpenCrewBot Next.js 16 + Mastra + LibSQL architecture into an autonomous multi-agent AI operating system.

```
+------------------------------------------------------------------------+
| Next.js App UI (OpenCrewBotApp + Sidebar + ChatView + WorkforceStudio) |
| Tabs: Chief of Staff | Agent Factory | Memory | Approvals | Skills     |
|       Scheduled Workflows | Models & Costs                             |
+------------------------------------------------------------------------+
                                   |
                                   v
+------------------------------------------------------------------------+
| Next.js Route Handlers (/api/workforce/* + /api/bots, rooms, events)   |
+------------------------------------------------------------------------+
   |                  |                  |                   |
   v                  v                  v                   v
Chief of Staff    Agent Factory    Approval Centre      Scheduler Daemon
(orchestrator.ts) (agent-factory)  (approvals.ts)       (scheduler.ts)
- DAG Decomposition - NL -> Bot     - ask / controlled   - Interval/Cron
- Parallel Waves    - Role/Skills     / full policies    - Pause / Resume
- Retry / Cancel                    - Block Rejected     - Run History
- Interrupt/Adapt                     Actions Strictly
- Restart Recovery
   |                  |                  |                   |
   +------------------+------------------+-------------------+
                      |
                      v
+------------------------------------------------------------------------+
| Shared Execution Substrate                                             |
| - Multi-Model Router (models.ts): Ollama qwen3:4b, OpenAI, Nebius, Mock|
| - Scoped Markdown Memory (memory-files.ts): bot/room/project/user + log|
| - Skills & Live Tools (skills.ts, integrations-local.ts):              |
|   GitHub REST API | CSV Funnel Analyzer | Web Research | Artifacts     |
| - LibSQL Storage (db.ts): bots, rooms, task_runs, approvals, schedules |
+------------------------------------------------------------------------+
```

## 2. Key Architectural Decisions
1. **Extension Over Rewrite:** Preserved `OpenCrewBot`'s existing LibSQL schema, Mastra `AgentController`, `@mention` room routing, and per-bot `MEMORY.md` safety redaction while adding modular server subsystems (`orchestrator.ts`, `agent-factory.ts`, `approvals.ts`, `scheduler.ts`, `skills.ts`, `integrations-local.ts`).
2. **DAG Wave Execution (`orchestrator.ts`):** Tasks specify `dependsOn: string[]`. Each loop iteration computes all `pending` steps whose dependencies are `completed` and runs them concurrently with `Promise.all`, with bounded hop guards (`maxHops`) and per-step retries (`maxRetries`).
3. **Strict Approval Enforcement (`approvals.ts`):** Before external sends or code modifications execute, `requiresApproval(mode, actionType)` parks the step in `awaiting_approval` and records a pending `ApprovalRecord`. Rejection sets `executed = false` and halts execution immediately.
4. **Local-First Multi-Model Fallback (`models.ts`):** Supports local Ollama (`http://127.0.0.1:11434`), OpenAI, Anthropic, Gemini, Nebius, and scripted Mock fallback cleanly without hard-coding a single vendor.
5. **Failure Recovery (`service.ts` + `orchestrator.ts`):** On server boot, `recoverInterruptedTasks()` detects interrupted `running` tasks/steps and resets them so operators can resume or retry without losing progress.
