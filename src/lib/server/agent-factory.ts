// Module B: Dynamic Natural-Language Agent Factory.
// Generates complete specialized Bot configurations from plain-English descriptions
// and persists them immediately without editing source code.
import type { ApprovalMode, Bot, MemoryScope } from "@/lib/shared/types";
import { appendAuditLog } from "./db";
import { appendScopedMemory } from "./memory-files";
import { DEFAULT_MODEL, callTextModel } from "./models";
import { createBot } from "./service";
import { allSkills, matchSkillsForInstruction } from "./skills";

function parseJsonObject(raw: string): Record<string, unknown> | null {
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed as Record<string, unknown>;
  } catch {
    // ignore
  }
  const start = raw.indexOf("{");
  const end = raw.lastIndexOf("}");
  if (start !== -1 && end > start) {
    try {
      const parsed = JSON.parse(raw.slice(start, end + 1));
      if (parsed && typeof parsed === "object") return parsed as Record<string, unknown>;
    } catch {
      // ignore
    }
  }
  return null;
}

const PALETTE = ["#2f7df6", "#0d9488", "#e0663d", "#7c3aed", "#1f9d6b", "#d97706", "#db2777"];

export async function createAgentFromPrompt(input: {
  prompt: string;
  model?: string;
  approval?: ApprovalMode;
  memoryScope?: MemoryScope;
}): Promise<{ bot: Bot; simulated: boolean }> {
  const availableSkills = await allSkills();
  const matchedSkills = matchSkillsForInstruction(input.prompt, availableSkills).map((s) => s.id);
  const chosenModel = input.model || DEFAULT_MODEL;

  const sysPrompt =
    "You design specialist AI workforce agents. Return ONLY JSON with keys: " +
    "name (max 24 chars), role, title, description, instructions, emoji, outputFormat, skills (array of skill ids).";
  const userPrompt =
    `Create an agent for this request: "${input.prompt}"\n` +
    `Available skill IDs: ${availableSkills.map((s) => s.id).join(", ")}\n` +
    `Return concise, actionable role instructions.`;

  const res = await callTextModel({
    prompt: userPrompt,
    system: sysPrompt,
    model: chosenModel,
    taskType: "agent_factory",
    expectJson: true,
    timeoutMs: 60_000,
  });

  const parsed = parseJsonObject(res.text) ?? {};
  const fallbackName = input.prompt
    .replace(/[^a-zA-Z0-9 ]/g, " ")
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ") || "Specialist";

  const name = String(parsed.name || fallbackName).slice(0, 32).trim();
  const role = String(parsed.role || parsed.title || "Autonomous Specialist").slice(0, 60);
  const title = String(parsed.title || role).slice(0, 40);
  const description = String(parsed.description || `Specialist agent generated for: ${input.prompt.slice(0, 140)}`);
  const instructions = String(
    parsed.instructions ||
      `Execute tasks related to: ${input.prompt}. Always ground recommendations in verifiable tool data and update persistent memory with durable insights.`,
  );
  const emoji = String(parsed.emoji || "🤖").slice(0, 4);
  const outputFormat = String(parsed.outputFormat || "Structured Markdown with Findings, Risks & Next Actions");
  const aiSkills = Array.isArray(parsed.skills)
    ? parsed.skills.map((s) => String(s)).filter((id) => availableSkills.some((sk) => sk.id === id))
    : [];
  const finalSkills = aiSkills.length ? aiSkills : matchedSkills.length ? matchedSkills : ["market-research"];
  const approval: ApprovalMode = input.approval || "controlled";
  const memoryScope: MemoryScope = input.memoryScope || "project";

  const bot = await createBot({
    name,
    title,
    role,
    description,
    instructions,
    emoji,
    color: PALETTE[Math.floor(Math.random() * PALETTE.length)],
    model: chosenModel,
    fallbackModel: "mock/scripted",
    skills: finalSkills,
    outputFormat,
    memoryScope,
    tools: {
      webSearch: true,
      memory: true,
      codeMode: false,
      browser: false,
      askUser: true,
    },
    approval,
    pinned: false,
  });

  appendScopedMemory(
    "project",
    "meetuniversity",
    `Created dynamic agent ${bot.name} (@${bot.handle}) for role "${role}"`,
    "NL Agent Factory creation",
    "AgentFactory",
  );
  await appendAuditLog({
    actor: "AgentFactory",
    action: "create_dynamic_agent",
    status: "ok",
    detail: `Created ${bot.name} (@${bot.handle}) with skills=[${finalSkills.join(", ")}] approval=${approval}`,
  });

  return { bot, simulated: res.simulated };
}
