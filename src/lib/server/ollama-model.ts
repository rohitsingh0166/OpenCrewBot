// Native streaming Ollama /api/chat adapter for Mastra's LanguageModelV2.
// Unlike Ollama's /v1/chat/completions compatibility shim, native /api/chat
// respects `think: false`, `keep_alive: "15m"`, and bounded CPU `num_ctx`,
// streaming first tokens immediately instead of stalling on hidden reasoning.
import { MastraLanguageModelV2Mock } from "@mastra/core/test-utils/llm-mock";
import { OLLAMA_BASE_URL } from "./config";

type StreamPart = Record<string, unknown>;

interface MastraPromptPart {
  type?: string;
  text?: string;
  toolCallId?: string;
  toolName?: string;
  input?: unknown;
  args?: unknown;
  output?: { value?: unknown } | unknown;
  result?: unknown;
}

interface MastraPromptMsg {
  role: string;
  content: unknown;
}

interface MastraToolDef {
  type?: string;
  name: string;
  description?: string;
  inputSchema?: unknown;
  parameters?: unknown;
}

function extractText(content: unknown): string {
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return String(content ?? "");
  return (content as MastraPromptPart[])
    .filter((p) => p.type === "text" && typeof p.text === "string")
    .map((p) => p.text)
    .join("\n");
}

function toOllamaMessages(prompt: MastraPromptMsg[]) {
  const out: Array<Record<string, unknown>> = [];
  for (const m of prompt) {
    if (m.role === "system" || m.role === "user") {
      out.push({ role: m.role, content: extractText(m.content) });
      continue;
    }
    if (m.role === "assistant") {
      const parts = Array.isArray(m.content) ? (m.content as MastraPromptPart[]) : [];
      const text = typeof m.content === "string" ? m.content : extractText(parts);
      const calls = parts
        .filter((p) => p.type === "tool-call" && p.toolName)
        .map((p) => {
          const rawArgs = p.input ?? p.args ?? {};
          let parsed: unknown = rawArgs;
          if (typeof rawArgs === "string") {
            try {
              parsed = JSON.parse(rawArgs);
            } catch {
              parsed = {};
            }
          }
          return { function: { name: p.toolName, arguments: parsed } };
        });
      out.push({
        role: "assistant",
        content: text,
        ...(calls.length ? { tool_calls: calls } : {}),
      });
      continue;
    }
    if (m.role === "tool") {
      const parts = Array.isArray(m.content) ? (m.content as MastraPromptPart[]) : [];
      if (!parts.length) {
        out.push({ role: "tool", content: extractText(m.content) });
        continue;
      }
      for (const p of parts) {
        const raw =
          p.output && typeof p.output === "object" && "value" in p.output
            ? (p.output as { value: unknown }).value
            : (p.output ?? p.result ?? p);
        out.push({ role: "tool", content: typeof raw === "string" ? raw : JSON.stringify(raw) });
      }
    }
  }
  return out;
}

function selectRelevantTools(tools: MastraToolDef[] | undefined, prompt: MastraPromptMsg[]) {
  if (!tools?.length) return undefined;
  const lastMsg = [...prompt].reverse().find((m) => m.role === "user" || m.role === "tool");
  const text = (lastMsg ? extractText(lastMsg.content) : "").toLowerCase();
  const isToolContinuation = prompt[prompt.length - 1]?.role === "tool";

  const allowed = new Set<string>();
  if (isToolContinuation) {
    // Keep only tools already referenced in recent assistant tool calls if continuing a turn
    for (const m of prompt.slice(-4)) {
      if (m.role === "assistant" && Array.isArray(m.content)) {
        for (const p of m.content as MastraPromptPart[]) {
          if (p.type === "tool-call" && p.toolName) allowed.add(p.toolName);
        }
      }
    }
  }
  if (/remember|memory|prefer|forget|note|update memory|always/.test(text)) {
    allowed.add("memory_add");
    allowed.add("memory_edit");
  }
  if (/csv|spreadsheet|sales|funnel|revenue|conversion/.test(text)) allowed.add("analyze_sales_csv");
  if (/github|repo|issue|commit|codebase/.test(text)) allowed.add("inspect_github_repo");
  if (/http|www\.|\.com|research|website|page|search|competitor|crawl|meetuniversity/.test(text)) {
    allowed.add("fetch_web_page");
    allowed.add("web_search");
    allowed.add("read_page");
  }
  if (/save|export|report|deliverable|markdown/.test(text)) allowed.add("save_deliverable");
  if (/send|email|slack|notion|notify|dispatch|publish/.test(text)) allowed.add("external_dispatch");
  if (/ask me|question|choose|clarify/.test(text)) allowed.add("ask_user");
  if (/browser|open /.test(text)) {
    for (const t of tools) if (t.name.startsWith("browser_")) allowed.add(t.name);
  }
  for (const t of tools) {
    if (t.name.startsWith("mcp_") || t.name.startsWith("COMPOSIO_")) allowed.add(t.name);
  }

  const list = tools
    .filter((t) => (!t.type || t.type === "function") && allowed.has(t.name))
    .map((t) => ({
      type: "function",
      function: {
        name: t.name,
        description: (t.description ?? "").slice(0, 120),
        parameters: t.inputSchema ?? t.parameters ?? { type: "object", properties: {} },
      },
    }));
  return list.length ? list : undefined;
}

export function createOllamaChatModel(modelTag: string) {
  const tag = modelTag.startsWith("ollama/") ? modelTag.slice("ollama/".length) : modelTag;
  return new MastraLanguageModelV2Mock({
    provider: "ollama",
    modelId: `ollama/${tag}`,
    doStream: (async (options: { prompt: unknown; tools?: MastraToolDef[]; abortSignal?: AbortSignal }) => {
      const promptMsgs = options.prompt as MastraPromptMsg[];
      const messages = toOllamaMessages(promptMsgs);
      const tools = selectRelevantTools(options.tools, promptMsgs);

      const res = await fetch(`${OLLAMA_BASE_URL}/api/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: tag,
          messages,
          ...(tools ? { tools } : {}),
          stream: true,
          think: false,
          keep_alive: "15m",
          options: {
            temperature: 0.25,
            num_ctx: 2048,
            num_predict: 360,
          },
        }),
        signal: options.abortSignal ?? AbortSignal.timeout(120_000),
      });

      if (!res.ok || !res.body) {
        throw new Error(`Ollama /api/chat failed: HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();

      const stream = new ReadableStream<StreamPart>({
        async start(controller) {
          controller.enqueue({ type: "stream-start", warnings: [] });
          let buffer = "";
          let textOpen = false;
          let reasoningOpen = false;
          let sawToolCall = false;
          let inputTokens = 120;
          let outputTokens = 0;
          const isQwen3 = tag.toLowerCase().includes("qwen3");
          let thinkResolved = !isQwen3;
          let thinkBuffer = "";

          const writeFinalDelta = (delta: string) => {
            if (!delta) return;
            if (!textOpen) {
              controller.enqueue({ type: "text-start", id: "t" });
              textOpen = true;
            }
            controller.enqueue({ type: "text-delta", id: "t", delta });
          };

          const emitText = (raw: string) => {
            if (!thinkResolved) {
              thinkBuffer += raw;
              const endIdx = thinkBuffer.indexOf("</think>");
              if (endIdx === -1) {
                const thoughtChunk = raw.replace(/<think>/gi, "");
                if (thoughtChunk) {
                  if (!reasoningOpen) {
                    controller.enqueue({ type: "reasoning-start", id: "r" });
                    reasoningOpen = true;
                  }
                  controller.enqueue({ type: "reasoning-delta", id: "r", delta: thoughtChunk });
                }
                return;
              }
              const after = thinkBuffer.slice(endIdx + "</think>".length).replace(/^\s+/, "");
              if (reasoningOpen) {
                controller.enqueue({ type: "reasoning-end", id: "r" });
                reasoningOpen = false;
              }
              thinkResolved = true;
              thinkBuffer = "";
              writeFinalDelta(after);
              return;
            }
            writeFinalDelta(raw.replace(/<\/?think>/gi, ""));
          };

          try {
            while (true) {
              const { value, done } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              const lines = buffer.split("\n");
              buffer = lines.pop() ?? "";

              for (const line of lines) {
                const trimmed = line.trim();
                if (!trimmed) continue;
                let chunk: {
                  message?: {
                    content?: string;
                    tool_calls?: Array<{ id?: string; function?: { name?: string; arguments?: unknown } }>;
                  };
                  done?: boolean;
                  prompt_eval_count?: number;
                  eval_count?: number;
                };
                try {
                  chunk = JSON.parse(trimmed);
                } catch {
                  continue;
                }

                if (chunk.message?.content) {
                  emitText(chunk.message.content);
                }

                if (chunk.message?.tool_calls?.length) {
                  if (textOpen) {
                    controller.enqueue({ type: "text-end", id: "t" });
                    textOpen = false;
                  }
                  for (const tc of chunk.message.tool_calls) {
                    const name = tc.function?.name;
                    if (!name) continue;
                    sawToolCall = true;
                    const args = tc.function?.arguments ?? {};
                    controller.enqueue({
                      type: "tool-call",
                      toolCallId: tc.id || `ollama-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                      toolName: name,
                      input: typeof args === "string" ? args : JSON.stringify(args),
                    });
                  }
                }

                if (chunk.done) {
                  if (typeof chunk.prompt_eval_count === "number") inputTokens = chunk.prompt_eval_count;
                  if (typeof chunk.eval_count === "number") outputTokens = chunk.eval_count;
                }
              }
            }
          } finally {
            if (!thinkResolved && thinkBuffer && !sawToolCall) {
              if (reasoningOpen) {
                controller.enqueue({ type: "reasoning-end", id: "r" });
                reasoningOpen = false;
              }
              writeFinalDelta(thinkBuffer.replace(/<\/?think>/gi, "").trim());
            }
            if (reasoningOpen) controller.enqueue({ type: "reasoning-end", id: "r" });
            if (textOpen) controller.enqueue({ type: "text-end", id: "t" });
            controller.enqueue({
              type: "finish",
              finishReason: sawToolCall ? "tool-calls" : "stop",
              usage: { inputTokens, outputTokens, totalTokens: inputTokens + outputTokens },
            });
            controller.close();
          }
        },
        cancel() {
          void reader.cancel();
        },
      });

      return { stream };
    }) as never,
  });
}

/** Keeps the local Ollama model loaded in RAM so first chat turns don't cold-load weights. */
export async function warmOllamaModel(modelId = "ollama/qwen3:4b"): Promise<void> {
  const tag = modelId.startsWith("ollama/") ? modelId.slice("ollama/".length) : modelId;
  try {
    await fetch(`${OLLAMA_BASE_URL}/api/generate`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ model: tag, keep_alive: "15m" }),
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    // Non-fatal if Ollama isn't running
  }
}
