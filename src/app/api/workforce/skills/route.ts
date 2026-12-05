import { body, handle } from "@/lib/server/http";
import { addCustomSkill, allSkills } from "@/lib/server/skills";

export async function GET() {
  return handle(async () => ({ skills: await allSkills() }));
}

export async function POST(request: Request) {
  return handle(async () => {
    const payload = await body<{
      name: string;
      category: string;
      description: string;
      tools: string[];
      instructions: string;
    }>(request);
    if (!payload.name?.trim()) throw new Error("Skill name is required.");
    const id = payload.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
    const skill = await addCustomSkill({ id, ...payload });
    return { skill };
  });
}
