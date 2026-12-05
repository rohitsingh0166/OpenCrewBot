// Module I: Scheduled AI Workflows Automation Engine.
// Supports recurring intervals, manual trigger, pause/resume, execution history, and failure reporting.
import { randomUUID } from "node:crypto";
import type { ScheduleWorkflow } from "@/lib/shared/types";
import { appendAuditLog, deleteScheduleRow, getSchedule, listSchedules, saveSchedule } from "./db";
import { publish } from "./bus";
import { createAndRunChiefOfStaffTask, runTaskLoop } from "./orchestrator";

const g = globalThis as unknown as { __opencrewbotScheduler?: NodeJS.Timeout };

export function startSchedulerDaemon(): void {
  if (g.__opencrewbotScheduler) return;
  g.__opencrewbotScheduler = setInterval(() => {
    void tickSchedules();
  }, 60_000);
}

async function tickSchedules(): Promise<void> {
  const now = Date.now();
  const schedules = await listSchedules();
  for (const s of schedules) {
    if (!s.enabled || s.lastStatus === "running") continue;
    const dueAt = s.nextRunAt ? Date.parse(s.nextRunAt) : 0;
    if (now >= dueAt) {
      await executeScheduleNow(s.id);
    }
  }
}

export async function createScheduleWorkflow(input: {
  name: string;
  instruction: string;
  intervalMinutes: number;
  cronLabel?: string;
}): Promise<ScheduleWorkflow> {
  const interval = Math.max(1, Math.min(10080, Math.round(input.intervalMinutes || 60)));
  const workflow: ScheduleWorkflow = {
    id: `sch-${randomUUID().slice(0, 8)}`,
    name: input.name.trim(),
    instruction: input.instruction.trim(),
    intervalMinutes: interval,
    cronLabel: input.cronLabel || `Every ${interval} min`,
    enabled: true,
    nextRunAt: new Date(Date.now() + interval * 60_000).toISOString(),
    history: [],
  };
  await saveSchedule(workflow);
  publish({ type: "schedules-changed" });
  return workflow;
}

export async function toggleScheduleWorkflow(id: string, enabled: boolean): Promise<ScheduleWorkflow | null> {
  const s = await getSchedule(id);
  if (!s) return null;
  s.enabled = enabled;
  if (enabled && !s.nextRunAt) {
    s.nextRunAt = new Date(Date.now() + s.intervalMinutes * 60_000).toISOString();
  }
  await saveSchedule(s);
  publish({ type: "schedules-changed" });
  return s;
}

export async function removeScheduleWorkflow(id: string): Promise<void> {
  await deleteScheduleRow(id);
  publish({ type: "schedules-changed" });
}

export async function executeScheduleNow(id: string): Promise<ScheduleWorkflow | null> {
  const s = await getSchedule(id);
  if (!s) return null;
  const startedAt = new Date().toISOString();
  s.lastStatus = "running";
  s.lastRunAt = startedAt;
  await saveSchedule(s);
  publish({ type: "schedules-changed" });

  try {
    const completed = await createAndRunChiefOfStaffTask({
      title: `[Scheduled] ${s.name}`,
      instruction: s.instruction,
      awaitCompletion: true,
    });
    const ok = completed?.status === "completed";
    s.lastStatus = ok ? "completed" : "failed";
    s.lastError = ok ? undefined : completed?.error || "Workflow halted or waiting on approval.";
    s.nextRunAt = new Date(Date.now() + s.intervalMinutes * 60_000).toISOString();
    s.history.unshift({
      runId: completed.id,
      startedAt,
      completedAt: new Date().toISOString(),
      status: ok ? "completed" : "failed",
      summary: (completed?.consolidatedOutput || completed?.steps.map((st) => st.title).join(", ") || "Executed").slice(0, 320),
      error: s.lastError,
    });
    if (s.history.length > 20) s.history.length = 20;
    await appendAuditLog({
      actor: "Scheduler",
      action: `schedule_run:${s.name}`,
      status: s.lastStatus,
      detail: s.history[0].summary,
    });
  } catch (err) {
    s.lastStatus = "failed";
    s.lastError = err instanceof Error ? err.message : String(err);
    s.history.unshift({
      runId: `err-${Date.now()}`,
      startedAt,
      completedAt: new Date().toISOString(),
      status: "failed",
      summary: "Execution error",
      error: s.lastError,
    });
  }
  await saveSchedule(s);
  publish({ type: "schedules-changed" });
  return s;
}
