// Multi-model router & catalog: supports local Ollama, Nebius, OpenAI, Anthropic,
// Google Gemini, task-based routing, fallback chains, cost tracking, and Mock mode.
import type { ModelOption } from "@/lib/shared/types";
import { OLLAMA_BASE_URL, isMock, keys } from "./config";

export const DEFAULT_MODEL = "ollama/qwen3:4b";

type Row = [id: string, provider: string, context: number, tools: boolean, reasoning: boolean, vision: boolean, inPerM: number, outPerM: number];

const STATIC: Row[] = [
  ["ollama/qwen3:4b", "Ollama (Local)", 32768, true, false, false, 0, 0],
  ["ollama/qwen2.5:1.5b", "Ollama (Local Fast CPU)", 32768, true, false, false, 0, 0],
  ["ollama/qwen3:8b", "Ollama (Local)", 32768, true, true, false, 0, 0],
  ["mock/scripted", "Mock Mode", 128000, true, false, false, 0, 0],
  ["openai/gpt-4o-mini", "OpenAI", 128000, true, false, true, 0.15, 0.6],
  ["openai/gpt-4o", "OpenAI", 128000, true, true, true, 2.5, 10.0],
  ["anthropic/claude-sonnet-4-20250514", "Anthropic", 200000, true, true, true, 3.0, 15.0],
  ["google/gemini-3.5-flash-lite", "Google Gemini", 1048576, true, true, true, 0.1, 0.4],
  ["google/gemini-2.5-flash", "Google Gemini", 1048576, true, true, true, 0.15, 0.6],
  ["MiniMaxAI/MiniMax-M3", "Nebius", 1048576, true, true, false, 0.3, 1.2],
  ["deepseek-ai/DeepSeek-V4-Flash-0731", "Nebius", 1024000, true, true, false, 0.14, 0.28],
  ["Qwen/Qwen3-30B-A3B-Instruct-2507", "Nebius", 262144, true, false, false, 0.1, 0.3],
];

function label(id: string): string {
  const name = id.includes("/") ? id.split("/").slice(1).join("/") : id;
  return name.replace(/[-_]/g, " ").replace(/\s+/g, " ").trim();
}

function fromRow([id, provider, context, tools, reasoning, vision, inPerM, outPerM]: Row, live = false): ModelOption {
  return { id, label: label(id), provider, context, tools, reasoning, vision, inputPerM: inPerM, outputPerM: outPerM, live };
}

const staticOptions = STATIC.map((r) => fromRow(r));

async function fetchOllamaModels(): Promise<ModelOption[]> {
  if (!keys.ollama()) return [];
  try {
    const res = await fetch(`${OLLAMA_BASE_URL}/api/tags`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    return (data.models ?? [])
      .map((m) => m.name ?? "")
      .filter(Boolean)
      .map((name) => ({
        id: `ollama/${name}`,
        label: `${name} (Local Ollama)`,
        provider: "Ollama (Local)",
        context: 32768,
        tools: true,
        reasoning: name.includes("qwen3"),
        vision: false,
        inputPerM: 0,
        outputPerM: 0,
        live: true,
      }));
  } catch {
    return [];
  }
}

async function fetchNebiusModels(): Promise<ModelOption[]> {
  const key = process.env.NEBIUS_API_KEY;
  if (!key) return [];
  try {
    const res = await fetch("https://api.tokenfactory.nebius.com/v1/models?verbose=true", {
      headers: { Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(6000),
    });
    if (!res.ok) return [];
    const json = (await res.json()) as { data?: Array<{ id: string; context_length?: number }> };
    return (json.data ?? []).slice(0, 15).map((m) => ({
      id: m.id,
      label: label(m.id),
      provider: "Nebius",
      context: m.context_length ?? 128000,
      tools: true,
      reasoning: false,
      vision: false,
      inputPerM: 0.2,
      outputPerM: 0.6,
      live: true,
    }));
  } catch {
    return [];
  }
}

const g = globalThis as unknown as {
  __opencrewbotModels?: { at: number; options: ModelOption[] };
  __opencrewbotUsage?: Array<{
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

const LIVE_TTL_MS = 60 * 1000;

export async function listModels(fresh = false): Promise<ModelOption[]> {
  const cached = g.__opencrewbotModels;
  if (!fresh && cached && Date.now() - cached.at < LIVE_TTL_MS) return cached.options;
  const [ollama, nebius] = await Promise.all([fetchOllamaModels(), fetchNebiusModels()]);
  const merged = new Map<string, ModelOption>();
  for (const m of staticOptions) merged.set(m.id, m);
  for (const m of nebius) merged.set(m.id, m);
  for (const m of ollama) merged.set(m.id, m);
  const options = [...merged.values()].sort((a, b) => Number(b.live) - Number(a.live) || a.provider.localeCompare(b.provider));
  g.__opencrewbotModels = { at: Date.now(), options };
  return options;
}

export async function findModel(id: string): Promise<ModelOption | undefined> {
  return (await listModels()).find((m) => m.id === id) ?? staticOptions.find((m) => m.id === id);
}

export function costUsd(model: ModelOption | undefined, input: number, output: number): number | null {
  if (!model || model.inputPerM === null || model.outputPerM === null) return null;
  return (input * model.inputPerM + output * model.outputPerM) / 1e6;
}

export function recordModelUsage(entry: {
  model: string;
  provider: string;
  taskType: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
  fallbackUsed: boolean;
}): void {
  g.__opencrewbotUsage ??= [];
  g.__opencrewbotUsage.unshift({ at: new Date().toISOString(), ...entry });
  if (g.__opencrewbotUsage.length > 200) g.__opencrewbotUsage.length = 200;
}

export function getUsageSummary() {
  const entries = g.__opencrewbotUsage ?? [];
  const totalInput = entries.reduce((s, e) => s + e.inputTokens, 0);
  const totalOutput = entries.reduce((s, e) => s + e.outputTokens, 0);
  const totalCostUsd = entries.reduce((s, e) => s + e.costUsd, 0);
  return { totalInput, totalOutput, totalCostUsd: Number(totalCostUsd.toFixed(6)), recent: entries.slice(0, 30) };
}

export function routeModelForTask(
  primaryModel: string,
  taskType: "planning" | "analysis" | "execution" | "fast",
  fallbackModel?: string
): { model: string; fallback: string } {
  const primary = (primaryModel || DEFAULT_MODEL).trim();
  const fallback = (fallbackModel || (primary.startsWith("ollama/") ? "mock/scripted" : DEFAULT_MODEL)).trim();
  if (taskType === "fast" && primary.includes("14b")) return { model: "ollama/qwen3:4b", fallback };
  return { model: primary, fallback };
}

export function isProviderReady(modelId: string): boolean {
  if (modelId.startsWith("mock/")) return true;
  if (modelId.startsWith("ollama/")) return keys.ollama();
  if (modelId.startsWith("openai/")) return keys.openai();
  if (modelId.startsWith("anthropic/")) return keys.anthropic();
  if (modelId.startsWith("google/")) return keys.gemini();
  return keys.nebius();
}

export type MastraResolvedModel =
  | { kind: "mock"; modelId: string }
  | { kind: "ollama"; modelId: string; mastraConfig: { id: `${string}/${string}`; url: string; apiKey: string; api: "chat" } }
  | { kind: "hosted"; modelId: string; mastraConfig: string };

function configuredCloudFallbacks(): string[] {
  const out: string[] = [];
  if (keys.gemini()) out.push("google/gemini-3.5-flash-lite");
  if (keys.openai()) out.push("openai/gpt-4o-mini");
  if (keys.nebius()) out.push("MiniMaxAI/MiniMax-M3");
  if (keys.anthropic()) out.push("anthropic/claude-sonnet-4-20250514");
  return out;
}

export function resolveMastraModelConfig(preferredModel: string, fallbackModel?: string): MastraResolvedModel {
  if (isMock() || preferredModel === "mock/scripted") {
    return { kind: "mock", modelId: "mock/scripted" };
  }
  const candidates = [preferredModel, fallbackModel, DEFAULT_MODEL, ...configuredCloudFallbacks(), "mock/scripted"].filter(
    (m): m is string => Boolean(m && m.trim())
  );
  for (const raw of candidates) {
    if (raw === "mock/scripted") return { kind: "mock", modelId: raw };
    if (!isProviderReady(raw)) continue;
    if (raw.startsWith("ollama/")) {
      const tag = raw.slice("ollama/".length) || "qwen3:4b";
      return {
        kind: "ollama",
        modelId: raw,
        mastraConfig: {
          id: `openai/${tag}`,
          url: `${OLLAMA_BASE_URL}/v1`,
          apiKey: "ollama",
          api: "chat",
        },
      };
    }
    const mastraId = raw.includes("/") && !raw.startsWith("openai/") && !raw.startsWith("anthropic/") && !raw.startsWith("google/")
      ? `nebius/${raw}`
      : raw;
    return { kind: "hosted", modelId: raw, mastraConfig: mastraId };
  }
  return { kind: "mock", modelId: "mock/scripted" };
}

function stripThink(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/gi, "").trim();
}

export async function callTextModel(opts: {
  prompt: string;
  system?: string;
  model?: string;
  fallbackModel?: string;
  taskType?: string;
  expectJson?: boolean;
  timeoutMs?: number;
}): Promise<{ text: string; modelUsed: string; provider: string; fallbackUsed: boolean; simulated: boolean; inputTokens: number; outputTokens: number }> {
  const candidates = [opts.model || DEFAULT_MODEL, opts.fallbackModel, DEFAULT_MODEL, ...configuredCloudFallbacks()].filter(
    (v, idx, arr): v is string => Boolean(v) && arr.indexOf(v) === idx
  );

  let attemptIdx = 0;
  for (const candidate of candidates) {
    const fallbackUsed = attemptIdx > 0;
    attemptIdx++;
    if (isMock() || candidate === "mock/scripted") break;

    if (candidate.startsWith("ollama/") && keys.ollama()) {
      const tag = candidate.slice("ollama/".length) || "qwen3:4b";
      try {
        const messages = [
          ...(opts.system ? [{ role: "system", content: opts.system }] : []),
          { role: "user", content: opts.expectJson ? `${opts.prompt}\n\nReturn ONLY valid JSON.` : opts.prompt },
        ];
        const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            model: tag,
            messages,
            stream: false,
            think: false,
            keep_alive: "15m",
            ...(opts.expectJson ? { format: "json" } : {}),
            options: { temperature: 0.2, num_ctx: 1536, num_predict: opts.expectJson ? 240 : 180 },
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 90_000),
        });
        if (!res.ok) throw new Error(`Ollama HTTP ${res.status}`);
        const data = (await res.json()) as { message?: { content?: string }; prompt_eval_count?: number; eval_count?: number };
        const text = stripThink(data.message?.content ?? "");
        const inputTokens = data.prompt_eval_count ?? Math.ceil(opts.prompt.length / 4);
        const outputTokens = data.eval_count ?? Math.ceil(text.length / 4);
        recordModelUsage({
          model: candidate,
          provider: "Ollama (Local)",
          taskType: opts.taskType ?? "orchestration",
          inputTokens,
          outputTokens,
          costUsd: 0,
          fallbackUsed,
        });
        return { text, modelUsed: candidate, provider: "Ollama (Local)", fallbackUsed, simulated: false, inputTokens, outputTokens };
      } catch {
        // Fall through to next fallback candidate cleanly
      }
    }

    if (candidate.startsWith("openai/") && keys.openai()) {
      try {
        const res = await fetch("https://api.openai.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.OPENAI_API_KEY}` },
          body: JSON.stringify({
            model: candidate.slice("openai/".length),
            messages: [
              ...(opts.system ? [{ role: "system", content: opts.system }] : []),
              { role: "user", content: opts.prompt },
            ],
            ...(opts.expectJson ? { response_format: { type: "json_object" } } : {}),
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
        });
        if (!res.ok) throw new Error(`OpenAI HTTP ${res.status}`);
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = data.choices?.[0]?.message?.content ?? "";
        const inputTokens = data.usage?.prompt_tokens ?? 0;
        const outputTokens = data.usage?.completion_tokens ?? 0;
        recordModelUsage({
          model: candidate,
          provider: "OpenAI",
          taskType: opts.taskType ?? "orchestration",
          inputTokens,
          outputTokens,
          costUsd: costUsd(await findModel(candidate), inputTokens, outputTokens) ?? 0,
          fallbackUsed,
        });
        return { text, modelUsed: candidate, provider: "OpenAI", fallbackUsed, simulated: false, inputTokens, outputTokens };
      } catch {
        // Fall through to fallback candidate
      }
    }

    if (!candidate.includes("/") && keys.nebius() || (candidate.startsWith("Qwen/") || candidate.startsWith("MiniMaxAI/") || candidate.startsWith("deepseek-ai/")) && keys.nebius()) {
      try {
        const res = await fetch("https://api.tokenfactory.nebius.com/v1/chat/completions", {
          method: "POST",
          headers: { "Content-Type": "application/json", Authorization: `Bearer ${process.env.NEBIUS_API_KEY}` },
          body: JSON.stringify({
            model: candidate,
            messages: [
              ...(opts.system ? [{ role: "system", content: opts.system }] : []),
              { role: "user", content: opts.prompt },
            ],
          }),
          signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
        });
        if (!res.ok) throw new Error(`Nebius HTTP ${res.status}`);
        const data = (await res.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
          usage?: { prompt_tokens?: number; completion_tokens?: number };
        };
        const text = data.choices?.[0]?.message?.content ?? "";
        const inputTokens = data.usage?.prompt_tokens ?? 0;
        const outputTokens = data.usage?.completion_tokens ?? 0;
        recordModelUsage({
          model: candidate,
          provider: "Nebius",
          taskType: opts.taskType ?? "orchestration",
          inputTokens,
          outputTokens,
          costUsd: costUsd(await findModel(candidate), inputTokens, outputTokens) ?? 0,
          fallbackUsed,
        });
        return { text, modelUsed: candidate, provider: "Nebius", fallbackUsed, simulated: false, inputTokens, outputTokens };
      } catch {
        // Fall through
      }
    }

    if (candidate.startsWith("google/") && keys.gemini()) {
      try {
        const gKey = process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY || "";
        const gModel = candidate.slice("google/".length) || "gemini-3.5-flash-lite";
        const res = await fetch(
          `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(gModel)}:generateContent?key=${encodeURIComponent(gKey)}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              ...(opts.system ? { systemInstruction: { parts: [{ text: opts.system }] } } : {}),
              contents: [{ role: "user", parts: [{ text: opts.expectJson ? `${opts.prompt}\n\nReturn ONLY valid JSON.` : opts.prompt }] }],
              ...(opts.expectJson ? { generationConfig: { responseMimeType: "application/json" } } : {}),
            }),
            signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
          },
        );
        if (!res.ok) throw new Error(`Gemini HTTP ${res.status}`);
        const data = (await res.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
          usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
        };
        const text = (data.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join("");
        const inputTokens = data.usageMetadata?.promptTokenCount ?? Math.ceil(opts.prompt.length / 4);
        const outputTokens = data.usageMetadata?.candidatesTokenCount ?? Math.ceil(text.length / 4);
        recordModelUsage({
          model: candidate,
          provider: "Google Gemini",
          taskType: opts.taskType ?? "orchestration",
          inputTokens,
          outputTokens,
          costUsd: costUsd(await findModel(candidate), inputTokens, outputTokens) ?? 0,
          fallbackUsed,
        });
        return { text, modelUsed: candidate, provider: "Google Gemini", fallbackUsed, simulated: false, inputTokens, outputTokens };
      } catch {
        // Fall through
      }
    }
  }

  // Mock fallback (explicitly tagged simulated: true)
  const mockText = opts.expectJson
    ? JSON.stringify({ summary: "Simulated local fallback response (no live model reachable).", simulated: true })
    : `[Mock Mode] Response for: ${opts.prompt.slice(0, 140)}`;
  recordModelUsage({
    model: "mock/scripted",
    provider: "Mock Mode",
    taskType: opts.taskType ?? "orchestration",
    inputTokens: 100,
    outputTokens: 40,
    costUsd: 0,
    fallbackUsed: true,
  });
  return {
    text: mockText,
    modelUsed: "mock/scripted",
    provider: "Mock Mode",
    fallbackUsed: true,
    simulated: true,
    inputTokens: 100,
    outputTokens: 40,
  };
}