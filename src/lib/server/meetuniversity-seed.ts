// Real-World Business Test Dataset & MeetUniversity 8+ Agent Workforce Seed.
import type { Bot } from "@/lib/shared/types";
import { listBots, listRooms, listSchedules } from "./db";
import { writeScopedMemory } from "./memory-files";
import { DEFAULT_MODEL } from "./models";
import { createScheduleWorkflow } from "./scheduler";
import { createBot, createRoom } from "./service";

export const MEETUNIVERSITY_DEMOS = [
  {
    id: "demo-1-market-intel",
    title: "Demo 1 · Market Intelligence",
    instruction:
      "Research the competitive landscape for MeetUniversity (https://www.meetuniversity.com/) across its product lines: Aspirations (career discovery), Study Abroad, and School Partnerships. Identify competitors, public pricing, target customers, positioning, comparison table, and strategic opportunities.",
  },
  {
    id: "demo-2-campaign",
    title: "Demo 2 · Class 11 Campaign",
    instruction:
      "Create a complete marketing campaign targeting Class 11 students for MeetUniversity's Aspirations product. Research Class 11 career concerns, develop 3 creative campaign concepts, prepare a 30-day content calendar, and write sample social/email drafts.",
  },
  {
    id: "demo-3-spreadsheet",
    title: "Demo 3 · Sales Funnel Audit",
    instruction:
      "Analyze the MeetUniversity sample sales CSV spreadsheet, calculate revenue and conversion rates per product line, identify funnel bottlenecks, and deliver prioritized revenue growth recommendations.",
  },
  {
    id: "demo-4-dev-team",
    title: "Demo 4 · GitHub Repo Plan",
    instruction:
      "Inspect the GitHub repository Studio1-OSS/OpenCrewBot, identify technical issues and architectural gaps, prepare a prioritized development plan, and request human approval before applying any repository code changes.",
  },
  {
    id: "demo-5-routine",
    title: "Demo 5 · Recurring Routine",
    instruction:
      "Run the recurring MeetUniversity competitor monitoring scan across Aspirations, Study Abroad, and School Partnerships, highlight pricing/positioning shifts, and store a timestamped digest.",
  },
  {
    id: "demo-6-memory",
    title: "Demo 6 · Memory & Adaptation",
    instruction:
      "Check saved user and MeetUniversity project memory, apply any operator formatting preferences or updated constraints, and confirm adapted recommendations in the final brief.",
  },
  {
    id: "demo-7-approval",
    title: "Demo 7 · Human Approval Gate",
    instruction:
      "Draft an external partnership update email for MeetUniversity School Principals and attempt external email dispatch (must pause for human approval and block execution if rejected).",
  },
];

export async function seedMeetUniversityWorkforce() {
  const existingBots = await listBots();
  const byName = new Map(existingBots.map((b) => [b.name.toLowerCase(), b]));
  const baseTools = { webSearch: true, memory: true, codeMode: false, browser: false, askUser: true };

  const specs = [
    {
      name: "Atlas",
      title: "Chief of Staff",
      role: "Executive Orchestrator",
      description: "Decomposes complex goals into parallel/sequential plans, assigns specialists, and consolidates deliverables.",
      instructions: "Plan dependencies clearly, delegate to specialist agents, resolve conflicts, and assemble structured executive outputs.",
      emoji: "🧭",
      color: "#1f9d6b",
      skills: ["presentation-creation", "market-research"],
      outputFormat: "Executive Plan & Consolidated Brief",
      approval: "controlled" as const,
      pinned: true,
    },
    {
      name: "Scout",
      title: "Market Research",
      role: "Web & Market Researcher",
      description: "Investigates markets, public websites, and student education trends with sourced findings.",
      instructions: "Gather concrete market intelligence for MeetUniversity, cite URLs, and note any unverified figures.",
      emoji: "🔭",
      color: "#2f7df6",
      skills: ["market-research", "lead-generation"],
      outputFormat: "Evidence-backed Research Brief",
      approval: "controlled" as const,
      pinned: true,
    },
    {
      name: "Priya",
      title: "Competitor Analyst",
      role: "Competitive Intelligence Specialist",
      description: "Benchmarks EdTech, Study Abroad, and career discovery competitors across pricing and positioning.",
      instructions: "Build structured Markdown competitor matrices highlighting pricing, ICP, strengths, and MeetUniversity whitespace.",
      emoji: "📊",
      color: "#7c3aed",
      skills: ["competitor-analysis", "market-research"],
      outputFormat: "Comparison Table & Whitespace Matrix",
      approval: "controlled" as const,
      pinned: false,
    },
    {
      name: "Quill",
      title: "Content & Campaigns",
      role: "Campaign & Copy Strategist",
      description: "Crafts Class 11 student campaigns, 30-day calendars, and personalized stakeholder emails.",
      instructions: "Write crisp, audience-first copy matching saved tone preferences. Require approval before external sending.",
      emoji: "✒️",
      color: "#e0663d",
      skills: ["email-drafting", "lead-generation", "presentation-creation"],
      outputFormat: "Campaign Strategy & 30-Day Calendar",
      approval: "ask" as const,
      pinned: false,
    },
    {
      name: "Vikram",
      title: "Business & Data Analyst",
      role: "Revenue & Funnel Analyst",
      description: "Parses sales spreadsheets/CSVs to compute conversion rates, revenue gaps, and unit economics.",
      instructions: "Use real CSV calculations first; identify top bottlenecks and quantify revenue uplift opportunities.",
      emoji: "📈",
      color: "#0d9488",
      skills: ["data-analysis", "financial-modelling"],
      outputFormat: "Funnel Metrics, Bottlenecks & Financial Model",
      approval: "controlled" as const,
      pinned: false,
    },
    {
      name: "Dev",
      title: "Engineering Lead",
      role: "GitHub Code Reviewer & Architect",
      description: "Inspects GitHub repos, audits architecture, files issues, and prepares approval-gated dev plans.",
      instructions: "Inspect real repo files/issues via GitHub API, rank P0/P1/P2 fixes, and never apply repo writes without human approval.",
      emoji: "🛠️",
      color: "#2563eb",
      skills: ["code-review"],
      outputFormat: "Technical Audit & Prioritized Roadmap",
      approval: "ask" as const,
      pinned: false,
    },
    {
      name: "Meera",
      title: "Growth & Aspirations",
      role: "K-12 School & Student Growth Lead",
      description: "Designs Aspirations Class 11 student acquisition and school partnership motions for MeetUniversity.",
      instructions: "Focus on Indian K-12 Class 11 students, parents, and school principals evaluating career discovery.",
      emoji: "🎓",
      color: "#d97706",
      skills: ["lead-generation", "market-research"],
      outputFormat: "Student & School GTM Playbook",
      approval: "controlled" as const,
      pinned: false,
    },
    {
      name: "Rohan",
      title: "QA & Governance",
      role: "Verification & Approval Officer",
      description: "Challenges assumptions, checks live vs simulated labels, and enforces human approval policies.",
      instructions: "Verify all numbers against source tool output, flag fabricated claims, and enforce Ask First gates on external actions.",
      emoji: "🛡️",
      color: "#db2777",
      skills: ["code-review", "data-analysis"],
      outputFormat: "Verification Checklist & Risk Sign-off",
      approval: "ask" as const,
      pinned: false,
    },
  ];

  const createdBots: Bot[] = [];
  for (const s of specs) {
    const existing = byName.get(s.name.toLowerCase());
    if (existing) {
      createdBots.push(existing);
    } else {
      const b = await createBot({
        ...s,
        model: DEFAULT_MODEL,
        fallbackModel: "mock/scripted",
        memoryScope: "project",
        tools: baseTools,
      });
      createdBots.push(b);
      byName.set(b.name.toLowerCase(), b);
    }
  }

  const getId = (name: string) => byName.get(name.toLowerCase())?.id ?? createdBots[0].id;
  const existingRooms = await listRooms();
  const roomNames = new Set(existingRooms.map((r) => r.name.toLowerCase()));

  const roomSpecs = [
    {
      name: "Executive War Room",
      topic: "Chief of Staff orchestration across MeetUniversity product lines",
      emoji: "🏛️",
      memberIds: [getId("Atlas"), getId("Scout"), getId("Vikram"), getId("Rohan")],
      leadId: getId("Atlas"),
      responder: "auto" as const,
      pinned: true,
    },
    {
      name: "Market & Competitor Intel",
      topic: "Competitor tracking for Aspirations, Study Abroad & School Partnerships",
      emoji: "🔎",
      memberIds: [getId("Scout"), getId("Priya"), getId("Meera")],
      leadId: getId("Priya"),
      responder: "auto" as const,
      pinned: false,
    },
    {
      name: "Class 11 Aspirations Campaign",
      topic: "Audience research, campaign concepts, and 30-day content calendar",
      emoji: "📣",
      memberIds: [getId("Meera"), getId("Quill"), getId("Scout")],
      leadId: getId("Quill"),
      responder: "auto" as const,
      pinned: false,
    },
    {
      name: "Engineering & Repo Audit",
      topic: "GitHub inspection, architecture review, and approval-gated changes",
      emoji: "⚙️",
      memberIds: [getId("Dev"), getId("Rohan"), getId("Atlas")],
      leadId: getId("Dev"),
      responder: "auto" as const,
      pinned: false,
    },
  ];

  for (const r of roomSpecs) {
    if (!roomNames.has(r.name.toLowerCase())) {
      await createRoom(r);
    }
  }

  writeScopedMemory(
    "project",
    "meetuniversity",
    `# MeetUniversity Workforce Memory\n\n- Website: https://www.meetuniversity.com/\n- Product Line 1: Aspirations (Career Discovery & Navigation for Class 11-12)\n- Product Line 2: Study Abroad / University Applications\n- Product Line 3: School Partnerships (B2B institutional collaborations)\n`,
    "Seed MeetUniversity project memory",
    "System",
  );

  const existingSchedules = await listSchedules();
  if (!existingSchedules.some((s) => s.name.toLowerCase().includes("competitor"))) {
    await createScheduleWorkflow({
      name: "Recurring MeetUniversity Competitor Monitor",
      instruction:
        "Monitor competitors for MeetUniversity Aspirations and Study Abroad, summarize pricing or positioning shifts, and save an updated competitor brief.",
      intervalMinutes: 1440,
      cronLabel: "Daily 09:00 IST (or manual trigger)",
    });
  }

  return {
    botsCount: (await listBots()).length,
    roomsCount: (await listRooms()).length,
    schedulesCount: (await listSchedules()).length,
  };
}
