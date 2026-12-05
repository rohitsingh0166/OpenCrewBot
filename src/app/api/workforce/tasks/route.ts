import { body, handle } from "@/lib/server/http";
import {
  cancelTaskRun,
  createAndRunChiefOfStaffTask,
  interruptAndAdaptTask,
  retryTaskRun,
} from "@/lib/server/orchestrator";

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      instruction: string;
      title?: string;
      roomId?: string;
      csvData?: string;
      model?: string;
    }>(request);
    if (!payload.instruction?.trim()) throw new Error("Provide an instruction for the Chief of Staff.");
    const task = await createAndRunChiefOfStaffTask(payload);
    return { task };
  });
}

export async function PATCH(request: Request) {
  return handle(async () => {
    const payload = await body<{
      taskId: string;
      action: "cancel" | "retry" | "interrupt";
      newInstruction?: string;
    }>(request);
    if (payload.action === "cancel") return { task: await cancelTaskRun(payload.taskId) };
    if (payload.action === "retry") return { task: await retryTaskRun(payload.taskId) };
    if (payload.action === "interrupt") {
      if (!payload.newInstruction?.trim()) throw new Error("Provide a new instruction to adapt the task.");
      return { task: await interruptAndAdaptTask(payload.taskId, payload.newInstruction) };
    }
    throw new Error("Unsupported task action.");
  });
}
