import { body, handle } from "@/lib/server/http";
import { analyzeSalesCsv, fetchPublicWebPage, inspectGitHubRepo } from "@/lib/server/integrations-local";

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      tool: "csv" | "github" | "web";
      input: string;
    }>(request);

    if (payload.tool === "csv") return { result: analyzeSalesCsv(payload.input) };
    if (payload.tool === "github") return { result: await inspectGitHubRepo(payload.input) };
    if (payload.tool === "web") return { result: await fetchPublicWebPage(payload.input) };
    throw new Error("Unsupported tool.");
  });
}
