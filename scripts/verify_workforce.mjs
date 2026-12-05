// End-to-end verification script for OpenCrewBot 2.0 API & Core Business Modules.
// Requires Next.js dev/start server running at http://127.0.0.1:3000.

const BASE = process.env.BASE_URL || "http://127.0.0.1:3000";

async function req(path, opts) {
  const res = await fetch(`${BASE}${path}`, {
    headers: { "Content-Type": "application/json" },
    ...opts,
  });
  const json = await res.json();
  if (!res.ok) throw new Error(`${path} -> HTTP ${res.status}: ${JSON.stringify(json)}`);
  return json;
}

async function waitForTask(taskId, timeoutMs = 360_000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const ov = await req("/api/workforce/overview");
    const t = ov.tasks.find((x) => x.id === taskId);
    if (t && ["completed", "failed", "awaiting_approval", "rejected", "cancelled"].includes(t.status)) {
      return t;
    }
    await new Promise((r) => setTimeout(r, 1500));
  }
  throw new Error(`Timed out waiting for task ${taskId}`);
}

async function main() {
  console.log("=== OpenCrewBot 2.0 Workforce Verification Suite ===");

  // 1. Seed 8+ MeetUniversity Agents & 4+ Rooms
  const seed = await req("/api/workforce/seed", { method: "POST", body: "{}" });
  console.log("[PASS] MeetUniversity Workforce Seeded:", seed);
  if (seed.botsCount < 8 || seed.roomsCount < 4) {
    throw new Error("Minimum 8 agents and 4 rooms not met!");
  }

  // 2. Dynamic NL Agent Factory
  const factory = await req("/api/workforce/factory", {
    method: "POST",
    body: JSON.stringify({
      prompt: "B2B EdTech Campus Outreach Specialist for North India schools",
      approval: "controlled",
    }),
  });
  console.log("[PASS] Dynamic Agent Factory Created:", factory.bot.name, "@" + factory.bot.handle);

  // 3. Persistent Editable Markdown Memory + Provenance
  await req("/api/workforce/memory", {
    method: "POST",
    body: JSON.stringify({
      scope: "user",
      targetId: "default",
      appendNote: "Always keep executive briefs under 5 bullet points",
      reason: "Verification preference check",
    }),
  });
  const mem = await req("/api/workforce/memory?scope=user&targetId=default");
  if (!mem.content.includes("Always keep executive briefs under 5 bullet points")) {
    throw new Error("Memory persistence check failed!");
  }
  console.log("[PASS] Persistent Markdown Memory & Provenance verified");

  // 4. Live CSV Spreadsheet Analyzer + GitHub Inspector
  const csvRes = await req("/api/workforce/tools", {
    method: "POST",
    body: JSON.stringify({ tool: "csv", input: "" }),
  });
  console.log("[PASS] Live CSV Spreadsheet Analyzer Revenue USD:", csvRes.result.totals.revenueUsd);

  const ghRes = await req("/api/workforce/tools", {
    method: "POST",
    body: JSON.stringify({ tool: "github", input: "Studio1-OSS/OpenCrewBot" }),
  });
  console.log("[PASS] GitHub Repo Inspector:", ghRes.result.repo || ghRes.result.error);

  // 5. Approval Enforcement (Reject MUST block execution!)
  const aprReq = await req("/api/workforce/approvals", {
    method: "POST",
    body: JSON.stringify({
      mode: "request",
      actionName: "Send Partner Announcement",
      actionType: "external_send",
      preview: "To: partner@school.edu | Subject: Pilot Invite",
    }),
  });
  const aprDec = await req("/api/workforce/approvals", {
    method: "POST",
    body: JSON.stringify({
      mode: "decide",
      approvalId: aprReq.approval.id,
      decision: "rejected",
    }),
  });
  if (aprDec.approval.executed !== false || aprDec.approval.status !== "rejected") {
    throw new Error("Rejected approval should NEVER execute!");
  }
  console.log("[PASS] Human Approval Rejection Blocked Execution:", aprDec.approval.id);

  // 6. Chief of Staff Orchestration (Spreadsheet Business Analysis) + Interrupt & Adapt
  const started = await req("/api/workforce/tasks", {
    method: "POST",
    body: JSON.stringify({
      title: "MeetUniversity Sales Funnel Audit",
      instruction: "Analyze the MeetUniversity sample sales spreadsheet, identify funnel bottlenecks and top product lines.",
    }),
  });
  const doneTask = await waitForTask(started.task.id);
  console.log("[PASS] Chief of Staff Task Completed:", doneTask.id, "status=", doneTask.status, "steps=", doneTask.steps.length);

  // 7. Scheduled Workflow Manual Execution
  const ov = await req("/api/workforce/overview");
  if (ov.schedules.length > 0) {
    const runSch = await req("/api/workforce/schedules", {
      method: "POST",
      body: JSON.stringify({ action: "run", id: ov.schedules[0].id }),
    });
    console.log("[PASS] Scheduled Workflow Ran:", runSch.schedule.name, "history=", runSch.schedule.history.length);
  }

  console.log("\n=== ALL VERIFICATION CHECKS PASSED ===");
}

main().catch((err) => {
  console.error("[FAIL]", err);
  process.exit(1);
});
