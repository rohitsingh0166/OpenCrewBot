import { createAgentFromPrompt } from "@/lib/server/agent-factory";
import { body, handle } from "@/lib/server/http";
import type { ApprovalMode, MemoryScope } from "@/lib/shared/types";

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      prompt: string;
      model?: string;
      approval?: ApprovalMode;
      memoryScope?: MemoryScope;
    }>(request);
    if (!payload.prompt?.trim()) throw new Error("Provide a natural language agent description.");
    return createAgentFromPrompt(payload);
  });
}
