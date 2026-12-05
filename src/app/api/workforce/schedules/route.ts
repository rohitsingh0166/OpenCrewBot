import { body, handle } from "@/lib/server/http";
import {
  createScheduleWorkflow,
  executeScheduleNow,
  removeScheduleWorkflow,
  toggleScheduleWorkflow,
} from "@/lib/server/scheduler";

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      action: "create" | "run" | "toggle" | "delete";
      id?: string;
      enabled?: boolean;
      name?: string;
      instruction?: string;
      intervalMinutes?: number;
      cronLabel?: string;
    }>(request);

    if (payload.action === "create") {
      if (!payload.name?.trim() || !payload.instruction?.trim()) throw new Error("Name and instruction required.");
      return {
        schedule: await createScheduleWorkflow({
          name: payload.name,
          instruction: payload.instruction,
          intervalMinutes: payload.intervalMinutes ?? 60,
          cronLabel: payload.cronLabel,
        }),
      };
    }
    if (payload.action === "run" && payload.id) return { schedule: await executeScheduleNow(payload.id) };
    if (payload.action === "toggle" && payload.id) return { schedule: await toggleScheduleWorkflow(payload.id, Boolean(payload.enabled)) };
    if (payload.action === "delete" && payload.id) {
      await removeScheduleWorkflow(payload.id);
      return { deleted: true };
    }
    throw new Error("Invalid schedule action.");
  });
}
