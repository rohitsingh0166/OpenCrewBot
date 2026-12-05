// Modules A, C & D: Intelligent Chief of Staff + Autonomous Task Execution Engine.
// Supports DAG task planning, parallel/sequential waves, retries, cancellation,
// interruption & adaptation, server-restart recovery, tool execution, human approval
// gating, and consolidated business deliverables.
import { randomUUID } from "node:crypto";
import type { Bot, ChatMessage, TaskRun, TaskStep } from "@/lib/shared/types";
import { appendAuditLog, getBot, getRoom, getTask, listBots, listTasks, saveMessage, saveTask } from "./db";
import { publish } from "./bus";
import { allScopedMemorySummary, appendScopedMemory } from "./memory-files";
import { DEFAULT_MODEL, callTextModel, routeModelForTask } from "./models";
import {
  analyzeSalesCsv,
  fetchPublicWebPage,
  inspectGitHubRepo,
  readSampleSalesCsv,
  saveWorkspaceDeliverable,
} from "./integrations-local";
import { requestApproval, requiresApproval } from "./approvals";
import { allSkills, matchSkillsForInstruction } from "./skills";
import { roomConversationId } from "./rooms";

const g = globalThis as unknown as {
  __opencrewbotCancelledTasks?: Set<string>;
  __opencrewbotRecovered?: boolean;
};

function cancelledSet(): Set<string> {
  return (g.__opencrewbotCancelledTasks ??= new Set());
}

/** Recover any tasks left running/pending before an unexpected server restart. */
export async function recoverInterruptedTasks(): Promise<number> {
  if (g.__opencrewbotRecovered) return 0;
  g.__opencrewbotRecovered = true;
  const tasks = await listTasks(50);
  let recovered = 0;
  for (const t of tasks) {
    if (t.status === "running") {
      t.status = "failed";
      t.error = "Interrupted by server restart — click Retry Failed / Resume to continue.";
      for (const s of t.steps) {
        if (s.status === "running") {
          s.status = "pending"; // ready for retry recovery
          s.error = "Reset to pending after server restart.";
        }
      }
      await saveTask(t);
      recovered++;
    }
  }
  return recovered;
}

function parsePlanSteps(raw: string): Array<{
  id: string;
  title: string;
  description: string;
  botHandle?: string;
  skill?: string;
  dependsOn?: string[];
  parallelGroup?: string;
  actionType?: string;
}> | null {
  try {
    const obj = JSON.parse(raw);
    if (Array.isArray(obj)) return obj;
    if (obj && Array.isArray(obj.steps)) return obj.steps;
  } catch {
    const start = raw.indexOf("{");
    const end = raw.lastIndexOf("}");
    if (start !== -1 && end > start) {
      try {
        const parsed = JSON.parse(raw.slice(start, end + 1));
        if (parsed && Array.isArray(parsed.steps)) return parsed.steps;
      } catch {
        // ignore
      }
    }
  }
  return null;
}

function pickSpecialist(bots: Bot[], query: string, preferredHandle?: string): Bot {
  if (preferredHandle) {
    const clean = preferredHandle.replace(/^@/, "").toLowerCase();
    const byHandle = bots.find((b) => b.handle.toLowerCase() === clean || b.name.toLowerCase() === clean);
    if (byHandle) return byHandle;
  }
  const q = query.toLowerCase();
  const ranked = bots
    .map((b) => {
      let score = 0;
      const hay = `${b.name} ${b.title} ${b.role ?? ""} ${b.description} ${(b.skills ?? []).join(" ")}`.toLowerCase();
      for (const tok of q.split(/\W+/)) if (tok.length > 3 && hay.includes(tok)) score += 2;
      if (/github|repo|code|issue|pr|bug/.test(q) && /dev|code|engineer|github/.test(hay)) score += 6;
      if (/csv|spreadsheet|funnel|revenue|sales|metric|conversion/.test(q) && /analy|data|revenue|finance|vikram/.test(hay)) score += 6;
      if (/compet|market|research|pricing|meetuniversity/.test(q) && /research|scout|compet|priya|market/.test(hay)) score += 5;
      if (/campaign|calendar|content|post|email|class 11|aspirations/.test(q) && /write|quill|content|campaign|growth|meera/.test(hay)) score += 5;
      if (/approv|qa|verify|review|external|send/.test(q) && /approv|qa|rohan|verify/.test(hay)) score += 4;
      return { bot: b, score };
    })
    .sort((a, b) => b.score - a.score);
  return ranked[0]?.bot ?? bots[0];
}

function detectActionType(text: string): { actionType: string; isExternal: boolean } {
  const t = text.toLowerCase();
  if (/send email|email draft.*send|slack|post to|dispatch|publish externally|external action/.test(t)) {
    return { actionType: "external_send", isExternal: true };
  }
  if (/apply.*change|edit.*repo|create pr|commit|modify code|refactor code/.test(t)) {
    return { actionType: "code_change", isExternal: true };
  }
  return { actionType: "analysis", isExternal: false };
}

async function gatherRealToolEvidence(step: TaskStep, instruction: string, csvData?: string): Promise<string> {
  const combined = `${instruction}\n${step.title}\n${step.description}`;
  const chunks: string[] = [];

  // 1. Live CSV / Spreadsheet Business Analysis when analytics/spreadsheet mentioned
  if (/csv|spreadsheet|sales|funnel|conversion|revenue|bottleneck/i.test(combined)) {
    const csv = analyzeSalesCsv(csvData || readSampleSalesCsv());
    chunks.push(`[TOOL: analyze_sales_csv — LIVE CALCULATION]\n${JSON.stringify(csv, null, 2)}`);
  }

  // 2. Live GitHub Repository Inspection when github.com/owner/repo or repo inspection mentioned
  const ghMatch = combined.match(/https?:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+/i) ||
    combined.match(/\b([A-Za-z0-9_.-]+\/OpenCrewBot|Studio1-OSS\/OpenCrewBot|rohitsingh0166\/[A-Za-z0-9_.-]+)\b/i);
  if (ghMatch || /github|repository|repo inspection/i.test(combined)) {
    const repoTarget = ghMatch ? ghMatch[0] : "Studio1-OSS/OpenCrewBot";
    const gh = await inspectGitHubRepo(repoTarget);
    chunks.push(`[TOOL: inspect_github_repo (${repoTarget})]\n${JSON.stringify(gh, null, 2)}`);
  }

  // 3. Live Public Website Research when HTTP URL (non-GitHub) is present
  const urls = [...combined.matchAll(/https?:\/\/[^\s)"']+/gi)].map((m) => m[0]).filter((u) => !u.includes("github.com"));
  if (urls.length || /meetuniversity\.com/i.test(combined)) {
    const targetUrl = urls[0] || "https://www.meetuniversity.com/";
    const page = await fetchPublicWebPage(targetUrl);
    chunks.push(`[TOOL: fetch_public_web_page (${targetUrl})]\nTitle: ${page.title}\nContent excerpt: ${page.text.slice(0, 1200)}${page.error ? `\nNote: ${page.error}` : ""}`);
  }

  return chunks.join("\n\n");
}

async function postToRoomIfLinked(roomId: string | undefined, bot: Bot, text: string) {
  if (!roomId) return;
  const msg: ChatMessage = {
    id: randomUUID(),
    conversationId: roomConversationId(roomId),
    role: "bot",
    botId: bot.id,
    createdAt: new Date().toISOString(),
    status: "done",
    parts: [{ kind: "text", text }],
    route: { by: "handoff" },
  };
  await saveMessage(msg);
  publish({ type: "message", message: msg });
}

export async function createAndRunChiefOfStaffTask(input: {
  instruction: string;
  title?: string;
  roomId?: string;
  csvData?: string;
  model?: string;
  awaitCompletion?: boolean;
}): Promise<TaskRun> {
  const bots = await listBots();
  if (!bots.length) throw new Error("No agents configured. Create or seed agents first.");

  const skills = await allSkills();
  const matchedSkills = matchSkillsForInstruction(input.instruction, skills);
  const chief = bots.find((b) => /atlas|chief/i.test(`${b.name} ${b.title} ${b.role ?? ""}`)) ?? bots[0];

  const plannerPrompt =
    `Decompose this business instruction into a 3-to-5 step multi-agent execution plan with parallelizable independent steps.\n` +
    `Instruction: "${input.instruction}"\n` +
    `Available agents:\n` +
    bots.map((b) => `- @${b.handle} (${b.name}, role: ${b.role || b.title}, skills: ${(b.skills ?? []).join(",")})`).join("\n") +
    `\nMatched skills: ${matchedSkills.map((s) => s.id).join(", ")}\n` +
    `Return ONLY compact single-line JSON: {"steps": [{"id":"step-1","title":"...","description":"...","botHandle":"handle","skill":"skill-id","dependsOn":[],"parallelGroup":"wave-1","actionType":"analysis|external_send|code_change"}]}.`;

  const route = routeModelForTask(input.model || chief.model || DEFAULT_MODEL, "planning", chief.fallbackModel);
  const planRes = await callTextModel({
    prompt: plannerPrompt,
    system: "You are the Chief of Staff AI planner. Always create a clean multi-agent DAG plan.",
    model: route.model,
    fallbackModel: route.fallback,
    taskType: "chief_of_staff_plan",
    expectJson: true,
    timeoutMs: 60_000,
  });

  const aiSteps = parsePlanSteps(planRes.text);
  const steps: TaskStep[] = [];

  if (aiSteps && aiSteps.length >= 2) {
    const validIds = new Set<string>();
    aiSteps.slice(0, 6).forEach((rawStep, i) => {
      const id = String(rawStep.id || `step-${i + 1}`);
      validIds.add(id);
    });
    aiSteps.slice(0, 6).forEach((rawStep, i) => {
      const id = String(rawStep.id || `step-${i + 1}`);
      const title = String(rawStep.title || `Subtask ${i + 1}`);
      const description = String(rawStep.description || title);
      const assignee = pickSpecialist(bots, `${title} ${description} ${rawStep.skill ?? ""}`, rawStep.botHandle);
      const { actionType, isExternal } = detectActionType(`${title} ${description} ${rawStep.actionType ?? ""}`);
      const dependsOn = Array.isArray(rawStep.dependsOn)
        ? rawStep.dependsOn.map(String).filter((d) => validIds.has(d) && d !== id)
        : [];
      steps.push({
        id,
        title,
        description,
        assignedBotId: assignee.id,
        assignedBotName: assignee.name,
        skill: rawStep.skill || assignee.skills?.[0] || matchedSkills[0]?.id,
        dependsOn,
        parallelGroup: String(rawStep.parallelGroup || (dependsOn.length ? "wave-2" : "wave-1")),
        status: "pending",
        requiresApproval: isExternal && requiresApproval(assignee.approval, actionType),
        retries: 0,
        maxRetries: 2,
        timeoutMs: 150_000,
      });
    });
  } else {
    // Deterministic Chief of Staff fallback DAG (parallel research/analysis -> consolidation/action)
    const researcher = pickSpecialist(bots, `research market github ${input.instruction}`);
    const analyst = pickSpecialist(bots, `analysis csv strategy ${input.instruction}`);
    const writer = pickSpecialist(bots, `writing campaign report ${input.instruction}`);
    const { isExternal, actionType } = detectActionType(input.instruction);

    steps.push(
      {
        id: "step-1",
        title: "Evidence & Context Gathering",
        description: `Gather primary research, repo/web metrics, and context for: ${input.instruction}`,
        assignedBotId: researcher.id,
        assignedBotName: researcher.name,
        skill: matchedSkills[0]?.id ?? "market-research",
        dependsOn: [],
        parallelGroup: "wave-1",
        status: "pending",
        requiresApproval: false,
        retries: 0,
        maxRetries: 2,
        timeoutMs: 150_000,
      },
      {
        id: "step-2",
        title: "Structured Business & Risk Analysis",
        description: `Evaluate metrics, bottlenecks, competitor gaps, and strategic opportunities for: ${input.instruction}`,
        assignedBotId: analyst.id,
        assignedBotName: analyst.name,
        skill: matchedSkills[1]?.id ?? "data-analysis",
        dependsOn: [],
        parallelGroup: "wave-1",
        status: "pending",
        requiresApproval: false,
        retries: 0,
        maxRetries: 2,
        timeoutMs: 150_000,
      },
      {
        id: "step-3",
        title: isExternal ? "Approval-Gated Action & Final Deliverable" : "Deliverable Assembly & Recommendations",
        description: `Synthesize upstream findings and execute/prepare the final deliverable for: ${input.instruction}`,
        assignedBotId: writer.id,
        assignedBotName: writer.name,
        skill: "presentation-creation",
        dependsOn: ["step-1", "step-2"],
        parallelGroup: "wave-2",
        status: "pending",
        requiresApproval: isExternal && requiresApproval(writer.approval, actionType),
        retries: 0,
        maxRetries: 2,
        timeoutMs: 150_000,
      },
    );
  }

  const task: TaskRun = {
    id: `task-${randomUUID().slice(0, 8)}`,
    title: input.title || input.instruction.slice(0, 72),
    instruction: input.instruction,
    roomId: input.roomId,
    status: "pending",
    createdAt: new Date().toISOString(),
    steps,
    totalTokens: planRes.inputTokens + planRes.outputTokens,
    estimatedCostUsd: 0,
  };

  await saveTask(task);
  publish({ type: "tasks-changed" });
  await appendAuditLog({
    actor: `ChiefOfStaff:${chief.name}`,
    action: "create_task_plan",
    status: "ok",
    detail: `Planned '${task.title}' with ${task.steps.length} steps`,
  });

  if (input.roomId) {
    const room = await getRoom(input.roomId);
    if (room) {
      await postToRoomIfLinked(
        input.roomId,
        chief,
        `**[Chief of Staff Plan — ${task.id}]**\nDecomposed instruction into ${steps.length} tasks:\n` +
          steps.map((s) => `- **${s.id}** (${s.assignedBotName} · ${s.parallelGroup}): ${s.title}${s.dependsOn.length ? ` [after ${s.dependsOn.join(", ")}]` : ""}`).join("\n"),
      );
    }
  }

  // Kick off autonomous execution (awaiting directly when caller like Scheduler requests it)
  if (input.awaitCompletion) {
    return (await runTaskLoop(task.id, input.csvData, input.model)) ?? task;
  }
  void runTaskLoop(task.id, input.csvData, input.model);
  return task;
}

export async function runTaskLoop(taskId: string, csvData?: string, overrideModel?: string): Promise<TaskRun | null> {
  const task = await getTask(taskId);
  if (!task) return null;
  if (cancelledSet().has(taskId)) return task;

  task.status = "running";
  task.startedAt ??= new Date().toISOString();
  await saveTask(task);
  publish({ type: "tasks-changed" });

  let guardHops = 0;
  const maxHops = task.steps.length * 3 + 4;

  while (guardHops < maxHops) {
    guardHops++;
    const fresh = await getTask(taskId);
    if (!fresh || cancelledSet().has(taskId) || fresh.status === "cancelled" || fresh.status === "rejected") {
      break;
    }

    const doneIds = new Set(fresh.steps.filter((s) => s.status === "completed").map((s) => s.id));
    const readySteps = fresh.steps.filter(
      (s) => s.status === "pending" && s.dependsOn.every((dep) => doneIds.has(dep)),
    );

    if (!readySteps.length) {
      const anyWaitingApproval = fresh.steps.some((s) => s.status === "awaiting_approval");
      const anyFailed = fresh.steps.some((s) => s.status === "failed");
      if (anyWaitingApproval) {
        fresh.status = "awaiting_approval";
      } else if (anyFailed) {
        fresh.status = "failed";
        fresh.completedAt = new Date().toISOString();
      } else if (fresh.steps.every((s) => s.status === "completed")) {
        await finalizeConsolidatedReport(fresh);
      }
      await saveTask(fresh);
      publish({ type: "tasks-changed" });
      break;
    }

    // Execute ready wave steps in parallel!
    await Promise.all(
      readySteps.map(async (step) => {
        step.status = "running";
        step.startedAt = new Date().toISOString();
        await saveTask(fresh);
        publish({ type: "tasks-changed" });

        const bot = (await getBot(step.assignedBotId)) ?? (await listBots())[0];
        const isFollowUpWave = step.dependsOn.length > 0;
        const memoryCtx = isFollowUpWave ? "" : allScopedMemorySummary(bot.id, fresh.roomId).slice(0, 360);
        const upstreamCtx = fresh.steps
          .filter((d) => step.dependsOn.includes(d.id) && d.output)
          .map((d) => `### ${d.assignedBotName} (${d.title})\n${(d.output ?? "").slice(0, 320)}`)
          .join("\n\n");

        let attempt = 0;
        let lastErr = "";
        while (attempt <= step.maxRetries) {
          attempt++;
          try {
            const evidence = isFollowUpWave
              ? ""
              : (await gatherRealToolEvidence(step, fresh.instruction, csvData)).slice(0, 800);
            const route = routeModelForTask(overrideModel || bot.model || DEFAULT_MODEL, "execution", bot.fallbackModel);

            const stepPrompt = [
              `Goal: ${fresh.instruction}`,
              `Step (${step.id}): ${step.title} — ${step.description}`,
              step.skill ? `Skill: ${step.skill}` : "",
              upstreamCtx ? `Collaborators:\n${upstreamCtx}` : "",
              evidence ? `Tool Data:\n${evidence}` : "",
              memoryCtx ? `Memory:\n${memoryCtx}` : "",
              `Reply in 3-4 concise bullet points (max 110 words) using exact metrics from the data.`,
            ]
              .filter(Boolean)
              .join("\n\n");

            const reply = await callTextModel({
              prompt: stepPrompt,
              system: `You are ${bot.name} (${bot.role || bot.title}). ${bot.instructions}`,
              model: route.model,
              fallbackModel: route.fallback,
              taskType: `step:${step.skill || "execution"}`,
              timeoutMs: step.timeoutMs,
            });

            fresh.totalTokens = (fresh.totalTokens ?? 0) + reply.inputTokens + reply.outputTokens;
            step.simulated = reply.simulated;

            // Check if this step triggers an external / code-change human approval gate
            const { actionType, isExternal } = detectActionType(`${fresh.instruction} ${step.title} ${step.description}`);
            if (step.requiresApproval || (isExternal && requiresApproval(bot.approval, actionType))) {
              const approval = await requestApproval({
                taskId: fresh.id,
                stepId: step.id,
                botId: bot.id,
                botName: bot.name,
                actionName: step.title,
                actionType,
                preview: reply.text.slice(0, 1200),
                payload: {
                  channel: /slack/i.test(fresh.instruction) ? "slack" : "email",
                  target: "MeetUniversity Stakeholders",
                  subject: step.title,
                  body: reply.text,
                  plan: reply.text,
                },
                permissionLevel: bot.approval,
              });
              step.status = "awaiting_approval";
              step.approvalId = approval.id;
              step.output = reply.text;
              await postToRoomIfLinked(
                fresh.roomId,
                bot,
                `⏸️ **[Approval Needed — ${approval.id}]** \`${step.title}\`\nAction paused under **${bot.approval}** mode. Review and Approve or Reject in the **Approval Centre**.`,
              );
              return;
            }

            step.status = "completed";
            step.completedAt = new Date().toISOString();
            step.output = reply.text;
            await postToRoomIfLinked(fresh.roomId, bot, `**${step.title} (${step.id}):**\n\n${reply.text.slice(0, 1200)}`);
            return;
          } catch (err) {
            step.retries = attempt;
            lastErr = err instanceof Error ? err.message : String(err);
          }
        }

        step.status = "failed";
        step.completedAt = new Date().toISOString();
        step.error = `Failed after ${step.retries} attempts: ${lastErr}`;
      }),
    );

    await saveTask(fresh);
    publish({ type: "tasks-changed" });
  }

  return getTask(taskId);
}

async function finalizeConsolidatedReport(task: TaskRun): Promise<void> {
  const sectionText = task.steps
    .map((s) => `## ${s.title} (${s.assignedBotName})\n${s.output || s.error || "(no output)"}`)
    .join("\n\n---\n\n");

  const report =
    `# Consolidated Workforce Deliverable: ${task.title}\n` +
    `**Task ID:** ${task.id} | **Status:** Completed | **Tokens:** ${task.totalTokens ?? 0}\n\n` +
    `**Instruction:** ${task.instruction}\n\n---\n\n${sectionText}\n`;

  const saved = saveWorkspaceDeliverable(`report-${task.id}.md`, report);
  task.consolidatedOutput = `${report}\n\n*Artifact saved locally at \`${saved.path}\`*`;
  task.status = "completed";
  task.completedAt = new Date().toISOString();

  appendScopedMemory(
    "project",
    "meetuniversity",
    `Completed task "${task.title}" (${task.id}) across ${task.steps.length} steps`,
    "Autonomous Chief of Staff execution",
    "ChiefOfStaff",
  );
  if (task.roomId) {
    appendScopedMemory("room", task.roomId, `Completed "${task.title}": ${saved.path}`, "Room task deliverable", "ChiefOfStaff");
  }
}

export async function cancelTaskRun(taskId: string): Promise<TaskRun | null> {
  cancelledSet().add(taskId);
  const task = await getTask(taskId);
  if (!task) return null;
  task.status = "cancelled";
  task.completedAt = new Date().toISOString();
  for (const s of task.steps) {
    if (s.status === "pending" || s.status === "running" || s.status === "awaiting_approval") {
      s.status = "cancelled";
    }
  }
  await saveTask(task);
  publish({ type: "tasks-changed" });
  return task;
}

export async function retryTaskRun(taskId: string): Promise<TaskRun | null> {
  cancelledSet().delete(taskId);
  const task = await getTask(taskId);
  if (!task) return null;
  for (const s of task.steps) {
    if (s.status === "failed" || s.status === "cancelled") {
      s.status = "pending";
      s.error = undefined;
    }
  }
  task.status = "pending";
  task.error = undefined;
  await saveTask(task);
  void runTaskLoop(taskId);
  return task;
}

/** Section 12 Requirement: Handle interruption with a new instruction and adapt cleanly. */
export async function interruptAndAdaptTask(taskId: string, newInstruction: string): Promise<TaskRun | null> {
  const task = await getTask(taskId);
  if (!task) return null;
  const bots = await listBots();
  const specialist = pickSpecialist(bots, newInstruction);
  const completedIds = task.steps.filter((s) => s.status === "completed").map((s) => s.id);
  const adaptStep: TaskStep = {
    id: `step-${task.steps.length + 1}`,
    title: "Adapted Instruction Follow-Up",
    description: `Operator interrupted with new direction: "${newInstruction}". Incorporate all prior completed findings and adapt deliverables accordingly.`,
    assignedBotId: specialist.id,
    assignedBotName: specialist.name,
    skill: specialist.skills?.[0] ?? "market-research",
    dependsOn: completedIds,
    parallelGroup: "adapted",
    status: "pending",
    requiresApproval: detectActionType(newInstruction).isExternal,
    retries: 0,
    maxRetries: 2,
    timeoutMs: 90_000,
  };
  task.instruction = `${task.instruction}\n[ADAPTED]: ${newInstruction}`;
  task.steps.push(adaptStep);
  task.status = "running";
  await saveTask(task);
  publish({ type: "tasks-changed" });
  void runTaskLoop(taskId);
  return task;
}
