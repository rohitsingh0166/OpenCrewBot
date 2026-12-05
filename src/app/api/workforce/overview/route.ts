import { connection } from "next/server";
import { appStatus } from "@/lib/server/config";
import { listApprovals, listAuditLogs, listBots, listRooms, listSchedules, listTasks } from "@/lib/server/db";
import { handle } from "@/lib/server/http";
import { SAMPLE_MEETUNIVERSITY_CSV, listIntegrationsStatus } from "@/lib/server/integrations-local";
import { listMemoryProvenance } from "@/lib/server/memory-files";
import { MEETUNIVERSITY_DEMOS } from "@/lib/server/meetuniversity-seed";
import { getUsageSummary, listModels } from "@/lib/server/models";
import { allSkills } from "@/lib/server/skills";

export async function GET() {
  await connection();
  return handle(async () => {
    const [bots, rooms, tasks, approvals, schedules, skills, integrations, models, auditLogs] = await Promise.all([
      listBots(),
      listRooms(),
      listTasks(50),
      listApprovals(100),
      listSchedules(),
      allSkills(),
      listIntegrationsStatus(),
      listModels(),
      listAuditLogs(80),
    ]);
    return {
      status: appStatus(),
      bots,
      rooms,
      tasks,
      approvals,
      schedules,
      skills,
      integrations,
      models,
      usage: getUsageSummary(),
      provenance: listMemoryProvenance(50),
      auditLogs,
      demos: MEETUNIVERSITY_DEMOS,
      sampleCsv: SAMPLE_MEETUNIVERSITY_CSV,
    };
  });
}
