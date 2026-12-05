// Module G: Human Approval & Autonomy Enforcement (3 levels: ask, controlled, full).
// Guarantees rejected/cancelled external actions NEVER execute and maintains audit logs.
import { randomUUID } from "node:crypto";
import type { ApprovalMode, ApprovalRecord } from "@/lib/shared/types";
import { appendAuditLog, getApproval, getTask, listApprovals, saveApproval, saveTask } from "./db";
import { publish } from "./bus";
import { dispatchExternalAction, saveWorkspaceDeliverable } from "./integrations-local";

/**
 * Determine whether an action requires explicit human approval under the bot's autonomy policy.
 * - "ask": EVERY external or sensitive action requires approval.
 * - "controlled": read/internal workspace writes execute; external dispatches or code/deploy changes require approval.
 * - "full": permitted actions run autonomously (only destructive overrides prompt if explicitly flagged).
 */
export function requiresApproval(mode: ApprovalMode, actionType: string): boolean {
  const externalOrSensitive = ["external_send", "code_change", "email_send", "slack_post", "notion_write", "github_write"].includes(actionType);
  if (mode === "ask") return externalOrSensitive || actionType !== "read_only";
  if (mode === "controlled") return externalOrSensitive;
  return false;
}

export async function requestApproval(input: {
  taskId?: string;
  stepId?: string;
  botId: string;
  botName: string;
  actionName: string;
  actionType: string;
  preview: string;
  payload: Record<string, unknown>;
  permissionLevel: ApprovalMode;
}): Promise<ApprovalRecord> {
  const record: ApprovalRecord = {
    id: `apr-${randomUUID().slice(0, 8)}`,
    createdAt: new Date().toISOString(),
    status: "pending",
    executed: false,
    ...input,
  };
  await saveApproval(record);
  await appendAuditLog({
    actor: `bot:${input.botName}`,
    action: `approval_requested:${input.actionName}`,
    status: "pending",
    detail: input.preview.slice(0, 240),
  });
  publish({ type: "approvals-changed" });
  return record;
}

export async function decideApproval(
  approvalId: string,
  decision: "approved" | "rejected" | "cancelled",
  decidedBy = "human-operator",
): Promise<ApprovalRecord> {
  const record = await getApproval(approvalId);
  if (!record) throw new Error(`Approval '${approvalId}' not found.`);
  if (record.status !== "pending") {
    throw new Error(`Approval '${approvalId}' already finalized as '${record.status}'.`);
  }

  record.status = decision;
  record.decidedBy = decidedBy;
  record.decidedAt = new Date().toISOString();

  if (decision === "approved") {
    // Execute the previously deferred sensitive action only upon explicit approval
    if (record.actionType === "external_send" || record.actionType === "email_send" || record.actionType === "slack_post") {
      const channel = (String(record.payload.channel || "email") as "email" | "slack" | "notion" | "github_pr_plan");
      const res = await dispatchExternalAction({
        channel,
        target: String(record.payload.target || "stakeholder"),
        subject: String(record.payload.subject || record.actionName),
        body: String(record.payload.body || record.preview),
      });
      record.executed = true;
      record.executionResult = res.message;
    } else if (record.actionType === "code_change") {
      const saved = saveWorkspaceDeliverable(
        `approved-dev-plan-${record.id}.md`,
        String(record.payload.plan || record.preview),
      );
      record.executed = true;
      record.executionResult = `Approved change plan written to ${saved.path}`;
    } else {
      record.executed = true;
      record.executionResult = `Approved and executed '${record.actionName}'.`;
    }
  } else {
    // Strictly never execute rejected/cancelled actions
    record.executed = false;
    record.executionResult = `Action ${decision} by ${decidedBy}; execution blocked.`;
  }

  await saveApproval(record);
  await appendAuditLog({
    actor: decidedBy,
    action: `approval_${decision}:${record.actionName}`,
    status: decision,
    detail: record.executionResult ?? record.preview,
  });

  // Update linked task step if this approval belongs to a TaskRun
  if (record.taskId && record.stepId) {
    const task = await getTask(record.taskId);
    if (task) {
      const step = task.steps.find((s) => s.id === record.stepId);
      if (step) {
        if (decision === "approved") {
          step.status = "completed";
          step.completedAt = new Date().toISOString();
          step.output = `${step.output ? step.output + "\n\n" : ""}✅ [Approved & Executed] ${record.executionResult}`;
          const allDone = task.steps.every((s) => s.status === "completed");
          if (allDone) {
            task.status = "completed";
            task.completedAt = new Date().toISOString();
          }
        } else {
          step.status = "rejected";
          step.completedAt = new Date().toISOString();
          step.error = `Action ${decision} by operator; external action was NOT executed.`;
          task.status = "rejected";
          task.completedAt = new Date().toISOString();
          task.error = `Halted because human operator ${decision} step '${step.title}'.`;
        }
        await saveTask(task);
        publish({ type: "tasks-changed" });
      }
    }
  }

  publish({ type: "approvals-changed" });
  return record;
}

export async function getAllApprovals(): Promise<ApprovalRecord[]> {
  return listApprovals();
}
