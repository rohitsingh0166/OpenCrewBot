// Module F: Reusable Skills Ecosystem (8 built-in skills + dynamic skill matching & storage).
import type { SkillDefinition } from "@/lib/shared/types";
import { listStoredSkills, saveSkill } from "./db";

export const BUILT_IN_SKILLS: SkillDefinition[] = [
  {
    id: "market-research",
    name: "Market Research",
    category: "Intelligence",
    description: "Investigate target markets, buyer demographics, pricing tiers, and institutional demand drivers with evidence.",
    tools: ["fetch_web_page", "save_deliverable", "memory_add"],
    instructions: "Gather concrete market facts, cite sources cleanly, and highlight unverified gaps explicitly.",
    builtIn: true,
  },
  {
    id: "competitor-analysis",
    name: "Competitor Analysis",
    category: "Strategy",
    description: "Benchmark direct and indirect competitors across products, public pricing, target segments, and whitespace.",
    tools: ["fetch_web_page", "save_deliverable"],
    instructions: "Produce structured comparison tables (Competitor, Core Product, Pricing, Positioning, Gap/Opportunity).",
    builtIn: true,
  },
  {
    id: "financial-modelling",
    name: "Financial Modelling",
    category: "Finance",
    description: "Analyze revenue funnels, CAC/LTV sensitivity, unit economics, and conversion uplift projections.",
    tools: ["analyze_sales_csv", "save_deliverable"],
    instructions: "Show step-by-step formulas, conversion bottlenecks, and conservative vs. upside scenarios.",
    builtIn: true,
  },
  {
    id: "presentation-creation",
    name: "Presentation Creation",
    category: "Content",
    description: "Turn findings into crisp executive slide decks and narrative outlines ready for leadership review.",
    tools: ["save_deliverable"],
    instructions: "Structure outputs as numbered slide decks with headlines, 3 data bullets per slide, and visual suggestions.",
    builtIn: true,
  },
  {
    id: "email-drafting",
    name: "Email Drafting",
    category: "Outreach",
    description: "Write concise personalized B2B outreach, campaign follow-ups, and stakeholder summaries.",
    tools: ["send_external_action", "memory_add"],
    instructions: "Keep outreach direct, clear, under 150 words, and require approval before external dispatch.",
    builtIn: true,
  },
  {
    id: "code-review",
    name: "Code Review",
    category: "Engineering",
    description: "Inspect GitHub repositories for architecture debt, security risks, dependency gaps, and roadmap priorities.",
    tools: ["inspect_github_repo", "save_deliverable"],
    instructions: "Identify concrete files/issues, prioritize P0/P1/P2 fixes, and require human approval before code mutations.",
    builtIn: true,
  },
  {
    id: "data-analysis",
    name: "Data Analysis",
    category: "Analytics",
    description: "Parse CSV/tabular business datasets to surface funnel bottlenecks, segment winners, and chart metrics.",
    tools: ["analyze_sales_csv", "save_deliverable"],
    instructions: "Always compute real sums, averages, and conversion rates directly from the CSV data.",
    builtIn: true,
  },
  {
    id: "lead-generation",
    name: "Lead Generation",
    category: "Growth",
    description: "Define ICP criteria, campaign calendars, and lead-capture workflows tailored to education & SaaS funnels.",
    tools: ["fetch_web_page", "save_deliverable"],
    instructions: "Segment leads by persona, urgency triggers, and tailored messaging hooks.",
    builtIn: true,
  },
];

export async function allSkills(): Promise<SkillDefinition[]> {
  const custom = await listStoredSkills();
  const map = new Map<string, SkillDefinition>();
  for (const s of BUILT_IN_SKILLS) map.set(s.id, s);
  for (const s of custom) map.set(s.id, s);
  return [...map.values()];
}

export async function addCustomSkill(input: Omit<SkillDefinition, "builtIn">): Promise<SkillDefinition> {
  const skill: SkillDefinition = { ...input, builtIn: false };
  await saveSkill(skill);
  return skill;
}

export function matchSkillsForInstruction(instruction: string, skills: SkillDefinition[]): SkillDefinition[] {
  const text = instruction.toLowerCase();
  const hits: Array<{ skill: SkillDefinition; score: number }> = [];
  for (const s of skills) {
    let score = 0;
    const words = `${s.name} ${s.category} ${s.description}`.toLowerCase().split(/\W+/);
    for (const w of words) {
      if (w.length > 3 && text.includes(w)) score += 1;
    }
    if (s.id === "competitor-analysis" && /compet|market|rival|landscape|pricing/.test(text)) score += 4;
    if (s.id === "market-research" && /research|market|meetuniversity|study abroad|aspirations/.test(text)) score += 4;
    if (s.id === "data-analysis" && /csv|spreadsheet|sales|funnel|conversion|revenue|dataset/.test(text)) score += 4;
    if (s.id === "financial-modelling" && /revenue|cac|ltv|financial|roi|margin|spreadsheet/.test(text)) score += 3;
    if (s.id === "code-review" && /github|repo|code|technical|bug|architecture|dev/.test(text)) score += 4;
    if (s.id === "lead-generation" && /campaign|class 11|calendar|student|audience|marketing|ads/.test(text)) score += 4;
    if (s.id === "email-drafting" && /email|outreach|send|message|slack|notify|campaign/.test(text)) score += 3;
    if (s.id === "presentation-creation" && /deck|slide|report|brief|summary|calendar/.test(text)) score += 2;
    if (score > 0) hits.push({ skill: s, score });
  }
  hits.sort((a, b) => b.score - a.score);
  return hits.slice(0, 4).map((h) => h.skill);
}
