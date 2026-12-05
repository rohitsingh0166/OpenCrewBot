"use client";

import clsx from "clsx";
import {
  Activity,
  BarChart3,
  Bot as BotIcon,
  Briefcase,
  CalendarClock,
  CheckCircle2,
  Cpu,
  Database,
  FileText,
  FolderGit2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Wrench,
  XCircle,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import type {
  ApprovalMode,
  ApprovalRecord,
  Bot,
  IntegrationStatus,
  MemoryProvenanceEntry,
  MemoryScope,
  ModelOption,
  Room,
  ScheduleWorkflow,
  SkillDefinition,
  TaskRun,
} from "@/lib/shared/types";
import { useApp } from "./OpenCrewBotApp";

type StudioTab =
  | "orchestrator"
  | "factory"
  | "memory"
  | "approvals"
  | "skills"
  | "schedules"
  | "models";

interface OverviewData {
  status: { mock: boolean; keys: Record<string, boolean> };
  bots: Bot[];
  rooms: Room[];
  tasks: TaskRun[];
  approvals: ApprovalRecord[];
  schedules: ScheduleWorkflow[];
  skills: SkillDefinition[];
  integrations: IntegrationStatus[];
  models: ModelOption[];
  usage: {
    totalInput: number;
    totalOutput: number;
    totalCostUsd: number;
    recent: Array<{
      at: string;
      model: string;
      provider: string;
      taskType: string;
      inputTokens: number;
      outputTokens: number;
      costUsd: number;
      fallbackUsed: boolean;
    }>;
  };
  provenance: MemoryProvenanceEntry[];
  auditLogs: Array<{ id: string; createdAt: string; actor: string; action: string; status: string; detail: string }>;
  demos: Array<{ id: string; title: string; instruction: string }>;
  sampleCsv: string;
}

interface CsvVisualData {
  totals: {
    leads: number;
    qualified: number;
    applications: number;
    enrolled: number;
    revenueUsd: number;
    overallConversionPct: number;
  };
  byProductLine: Array<{
    productLine: string;
    leads: number;
    qualified: number;
    enrolled: number;
    conversionPct: number;
    revenueUsd: number;
  }>;
  funnelStages?: Array<{
    stage: string;
    count: number;
    pctOfLeads: number;
    stepConversionPct: number;
  }>;
  bottlenecks: string[];
  opportunities: string[];
}

const STATUS_BADGE: Record<string, string> = {
  completed: "bg-emerald-50 text-emerald-700 border-emerald-200",
  approved: "bg-emerald-50 text-emerald-700 border-emerald-200",
  live: "bg-emerald-50 text-emerald-700 border-emerald-200",
  running: "bg-blue-50 text-blue-700 border-blue-200",
  awaiting_approval: "bg-amber-50 text-amber-800 border-amber-200",
  pending: "bg-amber-50 text-amber-800 border-amber-200",
  simulated: "bg-amber-50 text-amber-800 border-amber-200",
  hybrid: "bg-slate-100 text-slate-700 border-slate-200",
  failed: "bg-rose-50 text-rose-700 border-rose-200",
  rejected: "bg-rose-50 text-rose-700 border-rose-200",
  cancelled: "bg-slate-100 text-slate-600 border-slate-200",
};

export function WorkforceStudio() {
  const { refresh: refreshApp, toast } = useApp();
  const [tab, setTab] = useState<StudioTab>("orchestrator");
  const [data, setData] = useState<OverviewData | null>(null);
  const [busy, setBusy] = useState(false);

  // Tab 1: Chief of Staff
  const [instruction, setInstruction] = useState("");
  const [selectedRoomId, setSelectedRoomId] = useState("");
  const [csvInput, setCsvInput] = useState("");
  const [interruptText, setInterruptText] = useState<Record<string, string>>({});

  // Tab 2: Team Builder
  const [factoryPrompt, setFactoryPrompt] = useState("");
  const [factoryModel, setFactoryModel] = useState("ollama/qwen3:4b");
  const [factoryApproval, setFactoryApproval] = useState<ApprovalMode>("controlled");

  // Tab 3: Memory
  const [memScope, setMemScope] = useState<MemoryScope>("project");
  const [memTarget, setMemTarget] = useState("meetuniversity");
  const [memContent, setMemContent] = useState("");
  const [memReason, setMemReason] = useState("User preference / business update");

  // Tab 5: Tools, Visuals & Skills
  const [toolKind, setToolKind] = useState<"csv" | "github" | "web">("csv");
  const [toolInput, setToolInput] = useState("");
  const [toolResult, setToolResult] = useState<string>("");
  const [csvVisual, setCsvVisual] = useState<CsvVisualData | null>(null);
  const [newSkillName, setNewSkillName] = useState("");
  const [newSkillDesc, setNewSkillDesc] = useState("");

  // Tab 6: Schedules
  const [schName, setSchName] = useState("");
  const [schInstruction, setSchInstruction] = useState("");
  const [schInterval, setSchInterval] = useState(60);

  const loadOverview = useCallback(async () => {
    try {
      const res = await fetch("/api/workforce/overview", { cache: "no-store" });
      if (!res.ok) return;
      const json = (await res.json()) as OverviewData;
      setData(json);
      if (!csvInput && json.sampleCsv) setCsvInput(json.sampleCsv);
      if (!selectedRoomId && json.rooms[0]) setSelectedRoomId(json.rooms[0].id);
    } catch {
      // ignore polling hiccup
    }
  }, [csvInput, selectedRoomId]);

  useEffect(() => {
    void loadOverview();
    const timer = setInterval(() => void loadOverview(), 4000);
    return () => clearInterval(timer);
  }, [loadOverview]);

  const loadMemoryFile = useCallback(async (scope: MemoryScope, targetId: string) => {
    try {
      const res = await fetch(`/api/workforce/memory?scope=${encodeURIComponent(scope)}&targetId=${encodeURIComponent(targetId)}`);
      if (!res.ok) return;
      const json = (await res.json()) as { content: string };
      setMemContent(json.content ?? "");
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    if (tab === "memory") void loadMemoryFile(memScope, memTarget);
  }, [tab, memScope, memTarget, loadMemoryFile]);

  const post = async (url: string, payload: unknown, method = "POST") => {
    setBusy(true);
    try {
      const res = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await res.json()) as Record<string, unknown> & { error?: string };
      if (!res.ok) throw new Error(json.error || "Request failed");
      await loadOverview();
      await refreshApp();
      return json;
    } catch (err) {
      toast(err instanceof Error ? err.message : "Operation failed");
      return null;
    } finally {
      setBusy(false);
    }
  };

  const runLiveTool = async (kind: "csv" | "github" | "web", rawInput: string) => {
    const res = await post("/api/workforce/tools", {
      tool: kind,
      input: rawInput,
    });
    if (!res) return;
    setToolResult(JSON.stringify(res, null, 2));
    if (kind === "csv" && res.result && typeof res.result === "object") {
      setCsvVisual(res.result as CsvVisualData);
    }
  };

  // Auto-load sample CSV chart once when entering Tools & Visuals tab if none loaded yet
  useEffect(() => {
    if (tab === "skills" && !csvVisual && data?.sampleCsv) {
      void fetch("/api/workforce/tools", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tool: "csv", input: data.sampleCsv }),
      })
        .then((r) => (r.ok ? r.json() : null))
        .then((json: { result?: CsvVisualData } | null) => {
          if (json?.result) setCsvVisual(json.result);
        })
        .catch(() => {});
    }
  }, [tab, csvVisual, data?.sampleCsv]);

  const pendingApprovals = data?.approvals.filter((a) => a.status === "pending").length ?? 0;

  const maxRevenue = useMemo(() => {
    if (!csvVisual?.byProductLine?.length) return 1;
    return Math.max(...csvVisual.byProductLine.map((p) => p.revenueUsd), 1);
  }, [csvVisual]);

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-app text-ink">
      {/* Crisp Workspace Header */}
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-white px-6 py-4">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg border border-line bg-side text-ink">
            <Briefcase size={17} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-[16px] font-semibold tracking-tight text-ink">Workforce Operations</h1>
              <span
                className={clsx(
                  "rounded-md border px-2 py-0.5 text-[11px] font-medium",
                  data?.status.mock
                    ? "border-amber-200 bg-amber-50 text-amber-800"
                    : "border-emerald-200 bg-emerald-50 text-emerald-700",
                )}
              >
                {data?.status.mock ? "Mock Mode" : "Live Models"}
              </span>
            </div>
            <p className="text-[12.5px] text-mute">
              {data?.bots.length ?? 0} Agents · {data?.rooms.length ?? 0} Rooms · {data?.skills.length ?? 0} Skills
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            disabled={busy}
            onClick={async () => {
              const r = await post("/api/workforce/seed", {});
              if (r) toast("MeetUniversity workforce (8 agents, 4 rooms) ready.");
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3.5 py-2 text-[12.5px] font-medium text-accent-ink shadow-2xs transition-colors hover:bg-accent-hover disabled:opacity-50"
          >
            <Database size={14} /> Seed MeetUniversity Team
          </button>
          <button
            onClick={() => void loadOverview()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-white px-3 py-2 text-[12.5px] font-medium text-ink transition-colors hover:bg-side"
          >
            <RefreshCw size={13} /> Refresh
          </button>
        </div>
      </header>

      {/* Clean Underline Tab Navigation */}
      <nav className="flex flex-wrap gap-1 border-b border-line bg-side px-6">
        {[
          { id: "orchestrator", label: "Chief of Staff & Tasks", icon: <Activity size={14} /> },
          { id: "factory", label: "Team Builder", icon: <BotIcon size={14} /> },
          { id: "memory", label: "Memory", icon: <FileText size={14} /> },
          { id: "approvals", label: "Approvals", badge: pendingApprovals, icon: <ShieldCheck size={14} /> },
          { id: "skills", label: "Tools & Visuals", icon: <BarChart3 size={14} /> },
          { id: "schedules", label: "Schedules", icon: <CalendarClock size={14} /> },
          { id: "models", label: "Models & Cost", icon: <Cpu size={14} /> },
        ].map((item) => {
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setTab(item.id as StudioTab)}
              className={clsx(
                "inline-flex items-center gap-1.5 border-b-2 px-3 py-2.5 text-[13px] font-medium transition-colors",
                active
                  ? "border-accent text-accent"
                  : "border-transparent text-mute hover:text-ink",
              )}
            >
              {item.icon}
              <span>{item.label}</span>
              {"badge" in item && typeof item.badge === "number" && item.badge > 0 && (
                <span className="rounded-full bg-amber-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-amber-800">
                  {item.badge}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Main Content Scroll Area */}
      <div className="flex-1 overflow-y-auto bg-side/50 p-6">
        {tab === "orchestrator" && (
          <div className="mx-auto max-w-6xl space-y-5">
            {/* MeetUniversity Scenarios */}
            <section className="rounded-xl border border-line bg-white p-4 shadow-2xs">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
                <span className="text-[11.5px] font-semibold uppercase tracking-wider text-faint">
                  MeetUniversity Quick Scenarios
                </span>
                <span className="text-[12px] text-mute">Click any scenario to load its instruction</span>
              </div>
              <div className="flex flex-wrap gap-2">
                {data?.demos.map((d) => (
                  <button
                    key={d.id}
                    onClick={() => {
                      setInstruction(d.instruction);
                      if (d.id === "demo-5-routine") toast("Loaded Demo 5. You can run it directly or manage recurring cadence in Schedules.");
                      if (d.id === "demo-6-memory") toast("Loaded Demo 6. Edit preferences anytime in Memory or run now.");
                    }}
                    className="rounded-lg border border-line bg-side px-3 py-1.5 text-[12px] font-medium text-ink transition-colors hover:border-accent/50 hover:bg-accent-soft hover:text-accent"
                  >
                    {d.title}
                  </button>
                ))}
              </div>
            </section>

            {/* Task Launch Composer */}
            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink">Delegate a Multi-Agent Goal</h2>
                  <p className="text-[12.5px] text-mute">
                    The Chief of Staff decomposes goals into parallel &amp; dependent tasks, runs tools, and enforces approvals.
                  </p>
                </div>
                <select
                  value={selectedRoomId}
                  onChange={(e) => setSelectedRoomId(e.target.value)}
                  className="rounded-lg border border-line bg-side px-3 py-1.5 text-[12.5px] text-ink"
                >
                  <option value="">Standalone Workforce Run</option>
                  {data?.rooms.map((r) => (
                    <option key={r.id} value={r.id}>
                      Room: {r.name}
                    </option>
                  ))}
                </select>
              </div>
              <textarea
                rows={3}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="Describe a business objective (e.g. market intelligence on MeetUniversity, sales funnel audit, Class 11 marketing plan, or GitHub repo review)..."
                className="w-full rounded-lg border border-line bg-app p-3 text-[13.5px] text-ink placeholder:text-faint focus:border-accent focus:outline-none"
              />
              <details className="text-[12px] text-mute">
                <summary className="cursor-pointer font-medium text-accent">Attach CSV / Spreadsheet Dataset (pre-loaded)</summary>
                <textarea
                  rows={4}
                  value={csvInput}
                  onChange={(e) => setCsvInput(e.target.value)}
                  className="mt-2 w-full rounded-lg border border-line bg-side p-2.5 font-mono text-[11.5px] text-ink"
                />
              </details>
              <div className="flex justify-end">
                <button
                  disabled={busy || !instruction.trim()}
                  onClick={async () => {
                    const r = await post("/api/workforce/tasks", {
                      instruction,
                      roomId: selectedRoomId || undefined,
                      csvData: csvInput,
                    });
                    if (r) toast("Chief of Staff planned task DAG and started execution.");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink transition-colors hover:bg-accent-hover disabled:opacity-50"
                >
                  <Play size={14} /> Run Task Plan
                </button>
              </div>
            </section>

            {/* Execution History */}
            <section className="space-y-4">
              {data?.tasks.map((t) => (
                <div key={t.id} className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11.5px] text-faint">{t.id}</span>
                        <span className={clsx("rounded-md border px-2 py-0.5 text-[11px] font-medium", STATUS_BADGE[t.status] || "bg-side text-mute")}>
                          {t.status}
                        </span>
                        <span className="text-[11.5px] text-faint">Tokens: {(t.totalTokens ?? 0).toLocaleString()}</span>
                      </div>
                      <h3 className="mt-1 text-[15px] font-semibold text-ink">{t.title}</h3>
                      <p className="text-[12.5px] text-mute">{t.instruction}</p>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {(t.status === "running" || t.status === "pending" || t.status === "awaiting_approval") && (
                        <button
                          onClick={() => void post("/api/workforce/tasks", { taskId: t.id, action: "cancel" }, "PATCH")}
                          className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1 text-[12px] font-medium text-rose-700 hover:bg-rose-100"
                        >
                          Cancel
                        </button>
                      )}
                      {(t.status === "failed" || t.status === "cancelled") && (
                        <button
                          onClick={() => void post("/api/workforce/tasks", { taskId: t.id, action: "retry" }, "PATCH")}
                          className="rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-[12px] font-medium text-blue-700 hover:bg-blue-100"
                        >
                          Retry / Recover
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Step Cards */}
                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                    {t.steps.map((s) => (
                      <div key={s.id} className="space-y-1.5 rounded-lg border border-line bg-side/70 p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-mono text-[11px] text-faint">
                            {s.id} · {s.parallelGroup}
                          </span>
                          <span className={clsx("rounded-md border px-2 py-0.5 text-[10.5px] font-medium", STATUS_BADGE[s.status] || "bg-white text-mute")}>
                            {s.status}
                          </span>
                        </div>
                        <div className="text-[13px] font-semibold text-ink">{s.title}</div>
                        <div className="text-[11.5px] text-mute">
                          Owner: <strong className="text-ink">{s.assignedBotName}</strong> {s.skill ? `· ${s.skill}` : ""}
                        </div>
                        {s.dependsOn.length > 0 && (
                          <div className="text-[11px] text-faint">Waits on: {s.dependsOn.join(", ")}</div>
                        )}
                        {s.simulated && (
                          <div className="text-[10.5px] font-medium text-warn">Simulated fallback output</div>
                        )}
                        {s.error && <div className="text-[11.5px] text-danger">{s.error}</div>}
                        {s.output && (
                          <pre className="mt-1 max-h-32 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-white p-2.5 text-[11.5px] text-mute">
                            {s.output}
                          </pre>
                        )}
                      </div>
                    ))}
                  </div>

                  {/* Interrupt & Adapt */}
                  <div className="flex flex-wrap gap-2 pt-1">
                    <input
                      value={interruptText[t.id] ?? ""}
                      onChange={(e) => setInterruptText((prev) => ({ ...prev, [t.id]: e.target.value }))}
                      placeholder="Interrupt or add a new constraint to adapt this task..."
                      className="flex-1 rounded-lg border border-line bg-side px-3 py-1.5 text-[12.5px] text-ink placeholder:text-faint focus:border-accent focus:bg-white focus:outline-none"
                    />
                    <button
                      disabled={busy || !(interruptText[t.id] ?? "").trim()}
                      onClick={async () => {
                        await post(
                          "/api/workforce/tasks",
                          { taskId: t.id, action: "interrupt", newInstruction: interruptText[t.id] },
                          "PATCH",
                        );
                        setInterruptText((prev) => ({ ...prev, [t.id]: "" }));
                        toast("Task updated with follow-up instruction.");
                      }}
                      className="rounded-lg border border-line bg-white px-3 py-1.5 text-[12px] font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-50"
                    >
                      Interrupt &amp; Adapt
                    </button>
                  </div>

                  {t.consolidatedOutput && (
                    <details className="rounded-lg border border-emerald-200 bg-emerald-50/40 p-3.5">
                      <summary className="cursor-pointer text-[13px] font-semibold text-emerald-800">
                        Consolidated Deliverable Report
                      </summary>
                      <pre className="mt-2.5 max-h-80 overflow-auto whitespace-pre-wrap rounded-md border border-line bg-white p-3 text-[12px] text-ink">
                        {t.consolidatedOutput}
                      </pre>
                    </details>
                  )}
                </div>
              ))}
              {!data?.tasks.length && (
                <div className="rounded-xl border border-dashed border-line-strong bg-white p-8 text-center text-[13px] text-mute">
                  No tasks executed yet. Select a scenario above or enter an instruction to start.
                </div>
              )}
            </section>
          </div>
        )}

        {tab === "factory" && (
          <div className="mx-auto max-w-5xl space-y-5">
            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Create Specialist Agent</h2>
                <p className="text-[12.5px] text-mute">
                  Describe the role in plain English. Generates persona, instructions, skills, output format, memory scope, and registers immediately.
                </p>
              </div>
              <textarea
                rows={3}
                value={factoryPrompt}
                onChange={(e) => setFactoryPrompt(e.target.value)}
                placeholder="e.g. Create a CBSE School Partnerships Manager specializing in onboarding principals in Delhi NCR and preparing quarterly partnership proposals."
                className="w-full rounded-lg border border-line bg-app p-3 text-[13.5px] text-ink focus:border-accent focus:outline-none"
              />
              <div className="grid gap-3 md:grid-cols-2">
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-mute">Model Assignment</label>
                  <select
                    value={factoryModel}
                    onChange={(e) => setFactoryModel(e.target.value)}
                    className="w-full rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink"
                  >
                    {data?.models.map((m) => (
                      <option key={m.id} value={m.id}>
                        {m.provider} · {m.id}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] font-medium text-mute">Permission Policy</label>
                  <select
                    value={factoryApproval}
                    onChange={(e) => setFactoryApproval(e.target.value as ApprovalMode)}
                    className="w-full rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink"
                  >
                    <option value="ask">Ask First (every external or sensitive action waits)</option>
                    <option value="controlled">Controlled Access (internal safe; external asks)</option>
                    <option value="full">Full Access (autonomous execution)</option>
                  </select>
                </div>
              </div>
              <button
                disabled={busy || !factoryPrompt.trim()}
                onClick={async () => {
                  const r = await post("/api/workforce/factory", {
                    prompt: factoryPrompt,
                    model: factoryModel,
                    approval: factoryApproval,
                  });
                  if (r) {
                    setFactoryPrompt("");
                    toast("Specialist agent created and active.");
                  }
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
              >
                <Plus size={14} /> Create Agent
              </button>
            </section>

            <div className="grid gap-3 md:grid-cols-2">
              {data?.bots.map((b) => (
                <div key={b.id} className="rounded-xl border border-line bg-white p-4 shadow-2xs">
                  <div className="flex items-center justify-between gap-2">
                    <div className="font-semibold text-ink">
                      {b.emoji} {b.name} <span className="font-mono text-[11.5px] text-faint">@{b.handle}</span>
                    </div>
                    <span className="rounded-md border border-line bg-side px-2 py-0.5 text-[11px] font-medium text-mute">
                      {b.approval}
                    </span>
                  </div>
                  <div className="mt-1 text-[12px] font-medium text-accent">{b.role || b.title}</div>
                  <p className="mt-1 text-[12.5px] text-mute">{b.description}</p>
                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {(b.skills ?? []).map((s) => (
                      <span key={s} className="rounded-md border border-line bg-side px-2 py-0.5 text-[11px] text-mute">
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "memory" && (
          <div className="mx-auto grid max-w-6xl gap-5 md:grid-cols-2">
            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Persistent Markdown Memory</h2>
                <p className="text-[12px] text-mute">Inspect or update agent, room, project, and user preference files stored on disk.</p>
              </div>
              <div className="grid grid-cols-2 gap-2">
                <select
                  value={memScope}
                  onChange={(e) => {
                    const nextScope = e.target.value as MemoryScope;
                    setMemScope(nextScope);
                    if (nextScope === "project") setMemTarget("meetuniversity");
                    else if (nextScope === "user") setMemTarget("default");
                    else if (nextScope === "bot" && data?.bots[0]) setMemTarget(data.bots[0].id);
                    else if (nextScope === "room" && data?.rooms[0]) setMemTarget(data.rooms[0].id);
                  }}
                  className="rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink"
                >
                  <option value="project">Shared Project Memory</option>
                  <option value="user">User Preferences</option>
                  <option value="room">Shared Room Memory</option>
                  <option value="bot">Individual Agent MEMORY.md</option>
                </select>
                {memScope === "bot" ? (
                  <select value={memTarget} onChange={(e) => setMemTarget(e.target.value)} className="rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink">
                    {data?.bots.map((b) => (
                      <option key={b.id} value={b.id}>{b.name}</option>
                    ))}
                  </select>
                ) : memScope === "room" ? (
                  <select value={memTarget} onChange={(e) => setMemTarget(e.target.value)} className="rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink">
                    {data?.rooms.map((r) => (
                      <option key={r.id} value={r.id}>{r.name}</option>
                    ))}
                  </select>
                ) : (
                  <input value={memTarget} onChange={(e) => setMemTarget(e.target.value)} className="rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink" />
                )}
              </div>
              <textarea
                rows={12}
                value={memContent}
                onChange={(e) => setMemContent(e.target.value)}
                className="w-full rounded-lg border border-line bg-side p-3 font-mono text-[12px] text-ink focus:border-accent focus:bg-white focus:outline-none"
              />
              <input
                value={memReason}
                onChange={(e) => setMemReason(e.target.value)}
                placeholder="Reason for update (recorded in provenance history)..."
                className="w-full rounded-lg border border-line bg-app px-3 py-1.5 text-[12px] text-ink"
              />
              <button
                disabled={busy}
                onClick={async () => {
                  const r = await post("/api/workforce/memory", {
                    scope: memScope,
                    targetId: memTarget,
                    content: memContent,
                    reason: memReason,
                  });
                  if (r) toast("Markdown memory saved to disk.");
                }}
                className="rounded-lg bg-accent px-4 py-2 text-[13px] font-medium text-accent-ink hover:bg-accent-hover"
              >
                Save Memory File
              </button>
            </section>

            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Change History &amp; Provenance</h2>
                <p className="text-[12px] text-mute">Tracks what was remembered, when it changed, and why.</p>
              </div>
              <div className="max-h-[430px] space-y-2 overflow-y-auto">
                {data?.provenance.map((p) => (
                  <div key={p.id} className="rounded-lg border border-line bg-side/70 p-3 text-[12px]">
                    <div className="flex justify-between text-[11px] text-faint">
                      <span>{p.scope}/{p.targetId} · {p.author}</span>
                      <span>{new Date(p.createdAt).toLocaleString()}</span>
                    </div>
                    <div className="mt-1 font-medium text-ink">{p.note}</div>
                    <div className="mt-0.5 text-[11.5px] text-accent">Reason: {p.reason}</div>
                  </div>
                ))}
                {!data?.provenance.length && <div className="text-[12.5px] text-mute">No provenance entries recorded yet.</div>}
              </div>
            </section>
          </div>
        )}

        {tab === "approvals" && (
          <div className="mx-auto max-w-5xl space-y-5">
            <section className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-white p-4 shadow-2xs">
              <div>
                <h2 className="text-[15px] font-semibold text-ink">Human Approval Centre</h2>
                <p className="text-[12.5px] text-mute">
                  Enforces Ask First, Controlled Access &amp; Full Access policies. Rejected actions never execute.
                </p>
              </div>
              <button
                onClick={() =>
                  void post("/api/workforce/approvals", {
                    mode: "request",
                    actionName: "Send Partner Email (MeetUniversity School Partnerships)",
                    actionType: "external_send",
                    preview: "To: principals@partner-schools.example\nSubject: MeetUniversity Aspirations Pilot Proposal\nBody: Draft awaiting human sign-off.",
                  })
                }
                className="rounded-lg border border-line bg-side px-3 py-1.5 text-[12px] font-medium text-ink hover:border-accent hover:text-accent"
              >
                + Trigger Test Approval
              </button>
            </section>

            <div className="space-y-3">
              {data?.approvals.map((a) => (
                <div key={a.id} className="space-y-2.5 rounded-xl border border-line bg-white p-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[11px] text-faint">{a.id}</span>
                        <span className={clsx("rounded-md border px-2 py-0.5 text-[11px] font-medium", STATUS_BADGE[a.status])}>
                          {a.status}
                        </span>
                        <span className="text-[11.5px] text-mute">Policy: {a.permissionLevel}</span>
                      </div>
                      <h3 className="mt-1 text-[14px] font-semibold text-ink">
                        {a.actionName} <span className="font-normal text-mute">({a.botName})</span>
                      </h3>
                    </div>
                    {a.status === "pending" && (
                      <div className="flex gap-2">
                        <button
                          onClick={() => void post("/api/workforce/approvals", { mode: "decide", approvalId: a.id, decision: "approved" })}
                          className="inline-flex items-center gap-1 rounded-lg bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-ink hover:bg-accent-hover"
                        >
                          <CheckCircle2 size={14} /> Approve &amp; Run
                        </button>
                        <button
                          onClick={() => void post("/api/workforce/approvals", { mode: "decide", approvalId: a.id, decision: "rejected" })}
                          className="inline-flex items-center gap-1 rounded-lg border border-rose-200 bg-rose-50 px-3 py-1.5 text-[12px] font-medium text-rose-700 hover:bg-rose-100"
                        >
                          <XCircle size={14} /> Reject (Block)
                        </button>
                      </div>
                    )}
                  </div>
                  <pre className="max-h-32 overflow-auto whitespace-pre-wrap rounded-lg border border-line bg-side p-2.5 text-[12px] text-mute">
                    {a.preview}
                  </pre>
                  <div className="text-[12px] text-mute">
                    Executed: <strong className="text-ink">{a.executed ? "YES" : "NO"}</strong> {a.executionResult ? `· ${a.executionResult}` : ""}
                  </div>
                </div>
              ))}
            </div>

            <section className="rounded-xl border border-line bg-white p-4 shadow-2xs">
              <h3 className="mb-2 text-[14px] font-semibold text-ink">Security &amp; Action Audit Log</h3>
              <div className="max-h-60 space-y-1.5 overflow-y-auto font-mono text-[11.5px]">
                {data?.auditLogs.map((l) => (
                  <div key={l.id} className="flex flex-wrap justify-between gap-2 border-b border-line py-1">
                    <span className="text-ink">
                      [{l.status}] <strong>{l.actor}</strong> · {l.action}: {l.detail}
                    </span>
                    <span className="text-faint">{new Date(l.createdAt).toLocaleTimeString()}</span>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "skills" && (
          <div className="mx-auto max-w-6xl space-y-5">
            {/* Live CSV Funnel & Revenue Visualisations */}
            {csvVisual && (
              <section className="space-y-4 rounded-xl border border-line bg-white p-5 shadow-2xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-[15px] font-semibold text-ink">Sales Funnel &amp; Revenue Visualisations</h2>
                    <p className="text-[12px] text-mute">Calculated live from spreadsheet CSV rows (leads, conversion bottlenecks, product-line revenue)</p>
                  </div>
                  <span className="rounded-md border border-emerald-200 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700">
                    LIVE CALCULATION
                  </span>
                </div>

                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  <div className="rounded-lg border border-line bg-side/70 p-3.5">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Total Leads</div>
                    <div className="mt-1 text-[22px] font-bold text-ink">{csvVisual.totals.leads.toLocaleString()}</div>
                  </div>
                  <div className="rounded-lg border border-line bg-side/70 p-3.5">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Qualified / Applications</div>
                    <div className="mt-1 text-[22px] font-bold text-ink">
                      {csvVisual.totals.qualified.toLocaleString()} <span className="text-[14px] font-normal text-mute">→ {csvVisual.totals.applications}</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-line bg-side/70 p-3.5">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Enrolled / Conversion</div>
                    <div className="mt-1 text-[22px] font-bold text-accent">
                      {csvVisual.totals.enrolled} <span className="text-[14px] font-medium text-mute">({csvVisual.totals.overallConversionPct}%)</span>
                    </div>
                  </div>
                  <div className="rounded-lg border border-line bg-side/70 p-3.5">
                    <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Total Revenue (USD)</div>
                    <div className="mt-1 text-[22px] font-bold text-ok">${csvVisual.totals.revenueUsd.toLocaleString()}</div>
                  </div>
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  {/* Funnel Stage Bars */}
                  <div className="space-y-2.5 rounded-lg border border-line bg-side/50 p-4">
                    <div className="text-[13px] font-semibold text-ink">Conversion Funnel Drop-Off</div>
                    {(
                      csvVisual.funnelStages ?? [
                        { stage: "Total Leads", count: csvVisual.totals.leads, pctOfLeads: 100, stepConversionPct: 100 },
                        {
                          stage: "Qualified Leads",
                          count: csvVisual.totals.qualified,
                          pctOfLeads: csvVisual.totals.leads ? Math.round((csvVisual.totals.qualified / csvVisual.totals.leads) * 100) : 0,
                          stepConversionPct: 0,
                        },
                        {
                          stage: "Applications",
                          count: csvVisual.totals.applications,
                          pctOfLeads: csvVisual.totals.leads ? Math.round((csvVisual.totals.applications / csvVisual.totals.leads) * 100) : 0,
                          stepConversionPct: 0,
                        },
                        {
                          stage: "Enrolled",
                          count: csvVisual.totals.enrolled,
                          pctOfLeads: csvVisual.totals.overallConversionPct,
                          stepConversionPct: 0,
                        },
                      ]
                    ).map((st) => (
                      <div key={st.stage} className="space-y-1">
                        <div className="flex justify-between text-[12px]">
                          <span className="font-medium text-ink">{st.stage}</span>
                          <span className="font-mono text-mute">
                            {st.count.toLocaleString()} ({st.pctOfLeads}%)
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div className="h-full rounded-full bg-accent transition-all" style={{ width: `${Math.max(st.pctOfLeads, 3)}%` }} />
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Revenue by Product Line Bars */}
                  <div className="space-y-2.5 rounded-lg border border-line bg-side/50 p-4">
                    <div className="text-[13px] font-semibold text-ink">Revenue &amp; Conversion by Product Line</div>
                    {csvVisual.byProductLine.map((p) => (
                      <div key={p.productLine} className="space-y-1">
                        <div className="flex justify-between text-[12px]">
                          <span className="font-medium text-ink">{p.productLine}</span>
                          <span className="font-mono text-mute">
                            ${p.revenueUsd.toLocaleString()} · {p.conversionPct}% conv
                          </span>
                        </div>
                        <div className="h-2.5 w-full overflow-hidden rounded-full bg-slate-200">
                          <div
                            className="h-full rounded-full bg-emerald-600 transition-all"
                            style={{ width: `${Math.max((p.revenueUsd / maxRevenue) * 100, 4)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                    {csvVisual.bottlenecks.length > 0 && (
                      <div className="pt-1 text-[11.5px] text-amber-800">
                        <strong>Bottlenecks:</strong> {csvVisual.bottlenecks[0]}
                      </div>
                    )}
                  </div>
                </div>
              </section>
            )}

            {/* Direct Live Tools Runner */}
            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="text-[15px] font-semibold text-ink">Live Tools Workbench</h2>
                  <p className="text-[12px] text-mute">Test CSV spreadsheet calculation, GitHub REST inspection, or public web page extraction.</p>
                </div>
                <div className="flex gap-1.5">
                  <button
                    onClick={() => {
                      setToolKind("csv");
                      setToolInput(data?.sampleCsv ?? "");
                    }}
                    className={clsx("rounded-lg border px-3 py-1.5 text-[12px] font-medium", toolKind === "csv" ? "border-accent bg-accent text-accent-ink" : "border-line bg-side text-mute hover:text-ink")}
                  >
                    CSV Analyzer
                  </button>
                  <button
                    onClick={() => {
                      setToolKind("github");
                      setToolInput("Studio1-OSS/OpenCrewBot");
                    }}
                    className={clsx("rounded-lg border px-3 py-1.5 text-[12px] font-medium", toolKind === "github" ? "border-accent bg-accent text-accent-ink" : "border-line bg-side text-mute hover:text-ink")}
                  >
                    <FolderGit2 size={12} className="mr-1 inline" />GitHub Repo
                  </button>
                  <button
                    onClick={() => {
                      setToolKind("web");
                      setToolInput("https://www.meetuniversity.com/");
                    }}
                    className={clsx("rounded-lg border px-3 py-1.5 text-[12px] font-medium", toolKind === "web" ? "border-accent bg-accent text-accent-ink" : "border-line bg-side text-mute hover:text-ink")}
                  >
                    Web Fetch
                  </button>
                </div>
              </div>
              <textarea
                rows={4}
                value={toolInput || (toolKind === "csv" ? data?.sampleCsv ?? "" : "")}
                onChange={(e) => setToolInput(e.target.value)}
                className="w-full rounded-lg border border-line bg-side p-2.5 font-mono text-[12px] text-ink"
              />
              <button
                disabled={busy}
                onClick={() => void runLiveTool(toolKind, toolInput || data?.sampleCsv || "")}
                className="rounded-lg bg-accent px-4 py-1.5 text-[12.5px] font-medium text-accent-ink hover:bg-accent-hover"
              >
                Run Live Tool
              </button>
              {toolResult && (
                <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-side p-3 font-mono text-[11.5px] text-ink">
                  {toolResult}
                </pre>
              )}
            </section>

            {/* Integrations Matrix */}
            <section className="rounded-xl border border-line bg-white p-5 shadow-2xs">
              <h2 className="mb-3 text-[15px] font-semibold text-ink">Integrations Status (Live vs Simulated)</h2>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {data?.integrations.map((intg) => (
                  <div key={intg.id} className="rounded-lg border border-line bg-side/70 p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[13px] font-semibold text-ink">{intg.name}</span>
                      <span className={clsx("rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase", STATUS_BADGE[intg.kind])}>
                        {intg.kind}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] text-mute">{intg.description}</p>
                  </div>
                ))}
              </div>
            </section>

            {/* Skills Catalog */}
            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Wrench size={15} className="text-mute" />
                  <h2 className="text-[15px] font-semibold text-ink">Reusable Skills ({data?.skills.length ?? 0})</h2>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input value={newSkillName} onChange={(e) => setNewSkillName(e.target.value)} placeholder="New skill name" className="rounded-lg border border-line bg-side px-2.5 py-1 text-[12px] text-ink" />
                  <input value={newSkillDesc} onChange={(e) => setNewSkillDesc(e.target.value)} placeholder="Description" className="rounded-lg border border-line bg-side px-2.5 py-1 text-[12px] text-ink" />
                  <button
                    onClick={async () => {
                      if (!newSkillName.trim()) return;
                      await post("/api/workforce/skills", {
                        name: newSkillName,
                        category: "Custom",
                        description: newSkillDesc || "Custom workflow skill",
                        tools: ["fetch_web_page"],
                        instructions: newSkillDesc || newSkillName,
                      });
                      setNewSkillName("");
                      setNewSkillDesc("");
                    }}
                    className="rounded-lg border border-accent/40 bg-accent-soft px-3 py-1 text-[12px] font-medium text-accent hover:bg-blue-100"
                  >
                    + Add Skill
                  </button>
                </div>
              </div>
              <div className="grid gap-2.5 md:grid-cols-2 lg:grid-cols-4">
                {data?.skills.map((s) => (
                  <div key={s.id} className="rounded-lg border border-line bg-side/70 p-3">
                    <div className="text-[11px] font-semibold text-accent">{s.category}</div>
                    <div className="text-[13px] font-semibold text-ink">{s.name}</div>
                    <p className="mt-1 text-[11.5px] text-mute">{s.description}</p>
                  </div>
                ))}
              </div>
            </section>
          </div>
        )}

        {tab === "schedules" && (
          <div className="mx-auto max-w-5xl space-y-5">
            <section className="space-y-3 rounded-xl border border-line bg-white p-5 shadow-2xs">
              <h2 className="text-[15px] font-semibold text-ink">Scheduled Workflows</h2>
              <div className="grid gap-3 md:grid-cols-3">
                <input value={schName} onChange={(e) => setSchName(e.target.value)} placeholder="Workflow name (e.g. Weekly Competitor Watch)" className="rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink md:col-span-2" />
                <input type="number" min={1} value={schInterval} onChange={(e) => setSchInterval(Number(e.target.value))} placeholder="Interval (minutes)" className="rounded-lg border border-line bg-side px-3 py-2 text-[12.5px] text-ink" />
              </div>
              <textarea rows={2} value={schInstruction} onChange={(e) => setSchInstruction(e.target.value)} placeholder="Autonomous instruction to execute on schedule..." className="w-full rounded-lg border border-line bg-side p-2.5 text-[13px] text-ink" />
              <button
                disabled={busy || !schName.trim() || !schInstruction.trim()}
                onClick={async () => {
                  const r = await post("/api/workforce/schedules", {
                    action: "create",
                    name: schName,
                    instruction: schInstruction,
                    intervalMinutes: schInterval,
                  });
                  if (r) {
                    setSchName("");
                    setSchInstruction("");
                    toast("Scheduled workflow created.");
                  }
                }}
                className="rounded-lg bg-accent px-4 py-1.5 text-[12.5px] font-medium text-accent-ink hover:bg-accent-hover disabled:opacity-50"
              >
                + Create Schedule
              </button>
            </section>

            <div className="space-y-3">
              {data?.schedules.map((s) => (
                <div key={s.id} className="space-y-2 rounded-xl border border-line bg-white p-4 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-[14px] font-semibold text-ink">{s.name}</span>
                        <span className={clsx("rounded-md border px-2 py-0.5 text-[11px] font-medium", s.enabled ? "border-emerald-200 bg-emerald-50 text-emerald-700" : "border-line bg-side text-mute")}>
                          {s.enabled ? "Active" : "Paused"}
                        </span>
                        {s.lastStatus && (
                          <span className={clsx("rounded-md border px-2 py-0.5 text-[11px] font-medium", STATUS_BADGE[s.lastStatus] || "bg-side text-mute")}>
                            Last: {s.lastStatus}
                          </span>
                        )}
                      </div>
                      <p className="text-[12.5px] text-mute">{s.instruction}</p>
                      <div className="text-[11.5px] text-faint">Cadence: {s.cronLabel} · Next: {s.nextRunAt ? new Date(s.nextRunAt).toLocaleString() : "—"}</div>
                    </div>
                    <div className="flex gap-2">
                      <button onClick={() => void post("/api/workforce/schedules", { action: "run", id: s.id })} className="rounded-lg bg-accent px-3 py-1.5 text-[12px] font-medium text-accent-ink hover:bg-accent-hover">
                        Run Now
                      </button>
                      <button onClick={() => void post("/api/workforce/schedules", { action: "toggle", id: s.id, enabled: !s.enabled })} className="rounded-lg border border-line bg-side px-3 py-1.5 text-[12px] font-medium text-ink hover:bg-hover">
                        {s.enabled ? "Pause" : "Resume"}
                      </button>
                    </div>
                  </div>
                  {s.history.length > 0 && (
                    <div className="space-y-1 rounded-lg border border-line bg-side/70 p-2.5 text-[11.5px]">
                      <div className="font-semibold text-mute">Execution History:</div>
                      {s.history.slice(0, 4).map((h) => (
                        <div key={h.runId} className="flex justify-between gap-2 text-faint">
                          <span>[{h.status}] {h.summary}</span>
                          <span>{new Date(h.startedAt).toLocaleTimeString()}</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {tab === "models" && (
          <div className="mx-auto max-w-5xl space-y-5">
            <div className="grid gap-3 md:grid-cols-3">
              <div className="rounded-xl border border-line bg-white p-4 shadow-2xs">
                <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Total Input / Output Tokens</div>
                <div className="mt-1 text-[20px] font-bold text-ink">
                  {(data?.usage.totalInput ?? 0).toLocaleString()} / {(data?.usage.totalOutput ?? 0).toLocaleString()}
                </div>
              </div>
              <div className="rounded-xl border border-line bg-white p-4 shadow-2xs">
                <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Estimated Cloud Cost</div>
                <div className="mt-1 text-[20px] font-bold text-ok">${(data?.usage.totalCostUsd ?? 0).toFixed(4)}</div>
              </div>
              <div className="rounded-xl border border-line bg-white p-4 shadow-2xs">
                <div className="text-[11px] font-medium uppercase tracking-wide text-faint">Local Ollama Endpoint</div>
                <div className="mt-1 text-[14px] font-semibold text-accent">
                  {data?.status.keys.ollama ? "Configured (127.0.0.1:11434)" : "Disabled"}
                </div>
              </div>
            </div>

            <section className="rounded-xl border border-line bg-white p-5 shadow-2xs">
              <h2 className="mb-3 text-[15px] font-semibold text-ink">Model Routing &amp; Cost Ledger</h2>
              <div className="max-h-72 overflow-auto">
                <table className="w-full text-left text-[12.5px]">
                  <thead className="border-b border-line text-faint">
                    <tr>
                      <th className="py-2">Provider / Model</th>
                      <th>Task Type</th>
                      <th>Tokens (In/Out)</th>
                      <th>Fallback</th>
                      <th>Cost USD</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data?.usage.recent.map((u, idx) => (
                      <tr key={idx} className="border-b border-line/60">
                        <td className="py-2 font-medium text-ink">{u.provider} · {u.model}</td>
                        <td className="text-mute">{u.taskType}</td>
                        <td className="font-mono text-mute">{u.inputTokens} / {u.outputTokens}</td>
                        <td className="text-mute">{u.fallbackUsed ? "Yes (Fallback)" : "Primary"}</td>
                        <td className="font-mono text-ok">${u.costUsd.toFixed(5)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
