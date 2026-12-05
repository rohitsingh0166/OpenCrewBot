import { existsSync, mkdirSync, renameSync } from "node:fs";
import { resolve } from "node:path";
import type { AppStatus } from "@/lib/shared/types";

// The data folder is chosen at runtime, so keep the bundler from tracing it.
export const DATA_DIR = resolve(/*turbopackIgnore: true*/ process.env.OPENCREWBOT_DATA_DIR || "./data");
export const WORKSPACES_DIR = resolve(DATA_DIR, "workspaces");
mkdirSync(WORKSPACES_DIR, { recursive: true });

// The app was called CrewRoom before; carry an existing database over once.
const APP_DB_PATH = resolve(DATA_DIR, "opencrewbot.db");
const LEGACY_DB_PATH = resolve(DATA_DIR, "crewroom.db");
if (!existsSync(APP_DB_PATH) && existsSync(LEGACY_DB_PATH)) renameSync(LEGACY_DB_PATH, APP_DB_PATH);

export const APP_DB_URL = `file:${APP_DB_PATH}`;
export const MASTRA_DB_URL = `file:${resolve(DATA_DIR, "mastra.db")}`;

/** Local Ollama endpoint (from Assignment 2 setup or default loopback). */
export const OLLAMA_BASE_URL = (process.env.OLLAMA_BASE_URL || "http://127.0.0.1:11434").replace(/\/$/, "");

/** The single local owner every bot thread belongs to. */
export const OWNER_ID = "owner";

export const keys = {
  nebius: () => Boolean(process.env.NEBIUS_API_KEY),
  ollama: () =>
    process.env.OPENCREWBOT_DISABLE_OLLAMA !== "true" &&
    !(process.env.RENDER === "true" && !process.env.OLLAMA_BASE_URL),
  openai: () => Boolean(process.env.OPENAI_API_KEY),
  anthropic: () => Boolean(process.env.ANTHROPIC_API_KEY),
  gemini: () => Boolean(process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY),
  github: () => Boolean(process.env.GITHUB_TOKEN),
  tavily: () => Boolean(process.env.TAVILY_API_KEY),
  jev: () => Boolean(process.env.TYPESAFE_API_KEY),
  browserbase: () => Boolean(process.env.BROWSERBASE_API_KEY),
  composio: () => Boolean(process.env.COMPOSIO_API_KEY),
};

/** Force mock mode via OPENCREWBOT_MOCK=true, or when all providers are unavailable. */
export const isMock = () =>
  process.env.OPENCREWBOT_MOCK === "true" ||
  (!keys.ollama() && !keys.nebius() && !keys.openai() && !keys.anthropic() && !keys.gemini());

export function appStatus(): AppStatus {
  return {
    mock: isMock(),
    keys: {
      nebius: keys.nebius(),
      ollama: keys.ollama(),
      openai: keys.openai(),
      anthropic: keys.anthropic(),
      gemini: keys.gemini(),
      github: keys.github(),
      tavily: keys.tavily(),
      jev: keys.jev(),
      browserbase: keys.browserbase(),
      composio: keys.composio(),
    },
    dataDir: DATA_DIR,
  };
}