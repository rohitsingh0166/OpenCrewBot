import { body, handle } from "@/lib/server/http";
import { appendScopedMemory, listMemoryProvenance, readScopedMemory, writeScopedMemory } from "@/lib/server/memory-files";
import type { MemoryScope } from "@/lib/shared/types";

export async function GET(request: Request) {
  return handle(async () => {
    const url = new URL(request.url);
    const scope = (url.searchParams.get("scope") || "project") as MemoryScope;
    const targetId = url.searchParams.get("targetId") || (scope === "user" ? "default" : "meetuniversity");
    return {
      scope,
      targetId,
      content: readScopedMemory(scope, targetId),
      provenance: listMemoryProvenance(50),
    };
  });
}

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      scope: MemoryScope;
      targetId: string;
      content?: string;
      appendNote?: string;
      reason?: string;
    }>(request);

    const content =
      payload.appendNote !== undefined
        ? appendScopedMemory(
            payload.scope,
            payload.targetId,
            payload.appendNote,
            payload.reason || "Saved from Memory Manager",
            "human-operator",
          )
        : writeScopedMemory(
            payload.scope,
            payload.targetId,
            payload.content ?? "",
            payload.reason || "Direct Markdown edit",
            "human-operator",
          );

    return {
      ok: true,
      scope: payload.scope,
      targetId: payload.targetId,
      content,
      provenance: listMemoryProvenance(50),
    };
  });
}
