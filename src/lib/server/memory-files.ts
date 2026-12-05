// Each bot's memory is one Markdown file: data/workspaces/<botId>/MEMORY.md,
// plus scoped shared Markdown files (room, project, user) and provenance logs.
import { mkdirSync, readFileSync, renameSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import type { MemoryProvenanceEntry, MemoryScope } from "@/lib/shared/types";
import { DATA_DIR, WORKSPACES_DIR } from "./config";

/** How much of MEMORY.md goes into the prompt. The file itself can be longer. */
export const MEMORY_PROMPT_LIMIT = { lines: 200, bytes: 16 * 1024 };

export function workspaceDir(botId: string): string {
  const dir = join(WORKSPACES_DIR, botId.replace(/[^a-zA-Z0-9_-]/g, ""));
  mkdirSync(dir, { recursive: true });
  return dir;
}

export function memoryPath(botId: string): string {
  return join(workspaceDir(botId), "MEMORY.md");
}

export function readMemory(botId: string): string {
  const path = memoryPath(botId);
  return existsSync(path) ? readFileSync(path, "utf8") : "";
}

const SECRET_PATTERNS: RegExp[] = [
  /\b(sk|pk|rk|tvly|ak|ghp|gho|xox[abp])[-_][A-Za-z0-9_-]{12,}\b/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
  /\b(password|passwd|secret|api[_-]?key|token)\s*[:=]\s*\S+/gi,
];

/** Bots sometimes "helpfully" remember a key they saw. They don't get to keep it. */
export function redactSecrets(text: string): string {
  let out = text;
  for (const pattern of SECRET_PATTERNS) {
    out = out.replace(pattern, (m) => `«redacted ${m.length} chars»`);
  }
  return out;
}

export function writeMemory(botId: string, content: string): string {
  const path = memoryPath(botId);
  const clean = redactSecrets(content);
  const tmp = `${path}.${process.pid}.tmp`;
  writeFileSync(tmp, clean, { mode: 0o600 });
  renameSync(tmp, path);
  return clean;
}

export function deleteWorkspace(botId: string): void {
  rmSync(workspaceDir(botId), { recursive: true, force: true });
}

/** The slice of MEMORY.md that loads into the prompt, and whether it was cut. */
export function memoryForPrompt(botId: string): { text: string; truncated: boolean } {
  const full = readMemory(botId);
  let text = full.split("\n").slice(0, MEMORY_PROMPT_LIMIT.lines).join("\n");
  if (Buffer.byteLength(text) > MEMORY_PROMPT_LIMIT.bytes) {
    text = Buffer.from(text).subarray(0, MEMORY_PROMPT_LIMIT.bytes).toString("utf8");
  }
  return { text: text.trim(), truncated: text.length < full.trimEnd().length };
}

export function appendMemory(botId: string, note: string, section?: string): string {
  const today = new Date().toISOString().slice(0, 10);
  const line = `- ${note.trim().replace(/\n+/g, " ")} _(${today})_`;
  let content = readMemory(botId).trimEnd();
  if (section) {
    const heading = `## ${section.trim()}`;
    const idx = content.split("\n").findIndex((l) => l.trim().toLowerCase() === heading.toLowerCase());
    if (idx >= 0) {
      const lines = content.split("\n");
      let end = idx + 1;
      while (end < lines.length && !lines[end].startsWith("## ")) end++;
      while (end > idx + 1 && lines[end - 1].trim() === "") end--;
      lines.splice(end, 0, line);
      content = lines.join("\n");
    } else {
      content = `${content}${content ? "\n\n" : ""}${heading}\n${line}`;
    }
  } else {
    const afterHeading = /(^|\n)#[^\n]*$/.test(content);
    content = `${content}${content ? (afterHeading ? "\n\n" : "\n") : ""}${line}`;
  }
  return writeMemory(botId, `${content}\n`);
}

export function editMemory(botId: string, find: string, replace: string): { ok: boolean; reason?: string } {
  const content = readMemory(botId);
  const count = content.split(find).length - 1;
  if (!find || count === 0) return { ok: false, reason: "That exact text isn't in MEMORY.md. Read it again and copy the text exactly." };
  if (count > 1) return { ok: false, reason: `That text appears ${count} times. Include more surrounding words so it matches once.` };
  writeMemory(botId, content.replace(find, replace));
  recordMemoryProvenance({ scope: "bot", targetId: botId, note: replace || `Removed: ${find}`, reason: "Inline memory edit", author: "user/agent" });
  return { ok: true };
}

// ── Scoped Memory (Module E: Individual, Room, Project, User) + Provenance ─

const SCOPED_DIR = join(DATA_DIR, "memories");
const PROVENANCE_FILE = join(SCOPED_DIR, "provenance.json");
const OUTPUTS_DIR = join(DATA_DIR, "outputs");
mkdirSync(SCOPED_DIR, { recursive: true });
mkdirSync(OUTPUTS_DIR, { recursive: true });

export function outputsDir(): string {
  mkdirSync(OUTPUTS_DIR, { recursive: true });
  return OUTPUTS_DIR;
}

export function scopedMemoryPath(scope: MemoryScope, targetId = "default"): string {
  if (scope === "bot") return memoryPath(targetId);
  const safe = targetId.replace(/[^a-zA-Z0-9_-]/g, "") || "default";
  const dir = join(SCOPED_DIR, scope);
  mkdirSync(dir, { recursive: true });
  return join(dir, `${safe}.md`);
}

export function readScopedMemory(scope: MemoryScope, targetId = "default"): string {
  if (scope === "bot") return readMemory(targetId);
  const p = scopedMemoryPath(scope, targetId);
  if (existsSync(p)) return readFileSync(p, "utf8");
  if (scope === "user" && targetId === "default") {
    return "# User Preferences\n\n- Response style: concise, evidence-backed Markdown\n- Prioritize actionable business impact\n";
  }
  if (scope === "project" && targetId === "meetuniversity") {
    return "# MeetUniversity Project Context\n\n- Brand: MeetUniversity (https://www.meetuniversity.com/)\n- Product Lines: Aspirations (career discovery), Study Abroad / University Applications, School Partnerships\n";
  }
  return "";
}

export function writeScopedMemory(
  scope: MemoryScope,
  targetId: string,
  content: string,
  reason = "Edited via Memory Manager",
  author = "user",
): string {
  const clean = scope === "bot" ? writeMemory(targetId, content) : (() => {
    const p = scopedMemoryPath(scope, targetId);
    const sanitized = redactSecrets(content);
    const tmp = `${p}.${process.pid}.tmp`;
    writeFileSync(tmp, sanitized, { mode: 0o600 });
    renameSync(tmp, p);
    return sanitized;
  })();
  recordMemoryProvenance({
    scope,
    targetId,
    note: clean.split("\n").filter(Boolean).slice(-2).join(" | ").slice(0, 180),
    reason,
    author,
  });
  return clean;
}

export function appendScopedMemory(
  scope: MemoryScope,
  targetId: string,
  note: string,
  reason: string,
  author: string,
): string {
  const today = new Date().toISOString();
  const prev = readScopedMemory(scope, targetId).trimEnd();
  const entry = `- **${note.trim()}** _(${today.slice(0, 10)} · by ${author} · why: ${reason})_`;
  const next = writeScopedMemory(scope, targetId, `${prev}${prev ? "\n" : ""}${entry}\n`, reason, author);
  return next;
}

export function recordMemoryProvenance(input: Omit<MemoryProvenanceEntry, "id" | "createdAt">): MemoryProvenanceEntry {
  let list: MemoryProvenanceEntry[] = [];
  if (existsSync(PROVENANCE_FILE)) {
    try {
      list = JSON.parse(readFileSync(PROVENANCE_FILE, "utf8")) as MemoryProvenanceEntry[];
    } catch {
      list = [];
    }
  }
  const entry: MemoryProvenanceEntry = {
    id: randomUUID().slice(0, 8),
    createdAt: new Date().toISOString(),
    ...input,
  };
  list.unshift(entry);
  if (list.length > 300) list.length = 300;
  writeFileSync(PROVENANCE_FILE, JSON.stringify(list, null, 2), "utf8");
  return entry;
}

export function listMemoryProvenance(limit = 50): MemoryProvenanceEntry[] {
  if (!existsSync(PROVENANCE_FILE)) return [];
  try {
    return (JSON.parse(readFileSync(PROVENANCE_FILE, "utf8")) as MemoryProvenanceEntry[]).slice(0, limit);
  } catch {
    return [];
  }
}

export function allScopedMemorySummary(botId: string, roomId?: string): string {
  const sections: string[] = [];
  const userMem = readScopedMemory("user", "default").trim();
  if (userMem) sections.push(`### User Preferences (user/default.md)\n${userMem.slice(0, 2000)}`);
  const projMem = readScopedMemory("project", "meetuniversity").trim();
  if (projMem) sections.push(`### Shared Project Memory (project/meetuniversity.md)\n${projMem.slice(0, 2000)}`);
  if (roomId) {
    const roomMem = readScopedMemory("room", roomId).trim();
    if (roomMem) sections.push(`### Shared Room Memory (room/${roomId}.md)\n${roomMem.slice(0, 2000)}`);
  }
  const botMem = readMemory(botId).trim();
  if (botMem) sections.push(`### Individual Agent Memory (${botId}/MEMORY.md)\n${botMem.slice(0, 2000)}`);
  return sections.join("\n\n");
}
