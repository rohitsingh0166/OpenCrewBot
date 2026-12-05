import { decideApproval, requestApproval } from "@/lib/server/approvals";
import { body, handle } from "@/lib/server/http";
import type { ApprovalMode } from "@/lib/shared/types";

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      mode: "request" | "decide";
      approvalId?: string;
      decision?: "approved" | "rejected" | "cancelled";
      botId?: string;
      botName?: string;
      actionName?: string;
      actionType?: string;
      preview?: string;
      permissionLevel?: ApprovalMode;
      actionPayload?: Record<string, unknown>;
    }>(request);

    if (payload.mode === "decide") {
      if (!payload.approvalId || !payload.decision) throw new Error("approvalId and decision are required.");
      return { approval: await decideApproval(payload.approvalId, payload.decision) };
    }

    const approval = await requestApproval({
      botId: payload.botId || "manual",
      botName: payload.botName || "Operator Request",
      actionName: payload.actionName || "External Email Send",
      actionType: payload.actionType || "external_send",
      preview: payload.preview || "External partnership dispatch preview",
      payload: payload.actionPayload ?? { channel: "email", target: "partners@meetuniversity.com", subject: payload.actionName || "Update" },
      permissionLevel: payload.permissionLevel || "ask",
    });
    return { approval };
  });
}
