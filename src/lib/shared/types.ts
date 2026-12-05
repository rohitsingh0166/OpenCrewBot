// Types shared by the server and the browser. Everything here is plain JSON.

export type ApprovalMode = "ask" | "controlled" | "full";

export interface BotTools {
  /** Tavily search, extract and crawl. */
  webSearch: boolean;
  /** Read and update the bot's MEMORY.md. */
  memory: boolean;
  /** Let the model write one TypeScript function that calls several tools at once. */
  codeMode: boolean;
  /** A real browser (Playwright) the bot can drive. */
  browser: boolean;
  /** The bot may stop and ask you a question with a card in chat. */
  askUser: boolean;
}

export interface Bot {
  id: string;
  name: string;
  /** Lowercase handle used for @mentions in rooms. */
  handle: string;
  title: string;
  description: string;
  instructions: string;
  emoji: string;
  color: string;
  model: string;
  fallbackModel?: string;
  role?: string;
  skills?: string[];
  outputFormat?: string;
  memoryScope?: MemoryScope;
  tools: BotTools;
  /** Connection ids this bot may use: `composio:<toolkit>` or `mcp:<serverId>`. */
  connections: string[];
  approval: ApprovalMode;
  pinned: boolean;
  createdAt: string;
}

export type BotInput = Omit<Bot, "id" | "createdAt" | "handle" | "connections"> & {
  handle?: string;
  connections?: string[];
};

export type RoomResponder = "auto" | "lead" | "everyone";

export interface Room {
  id: string;
  name: string;
  topic: string;
  emoji: string;
  memberIds: string[];
  leadId: string | null;
  responder: RoomResponder;
  pinned: boolean;
  createdAt: string;
}

export type RoomInput = Omit<Room, "id" | "createdAt">;

/** `dm:<botId>` or `room:<roomId>`. */
export type ConversationId = string;

export interface Source {
  title: string;
  url: string;
}

export type ToolStatus = "running" | "awaiting-approval" | "done" | "error" | "denied";

export type Part =
  | { kind: "text"; text: string }
  | { kind: "reasoning"; text: string }
  | {
      kind: "tool";
      toolCallId: string;
      name: string;
      label: string;
      detail?: string;
      status: ToolStatus;
      preview?: string;
      sources?: Source[];
    }
  | {
      kind: "question";
      toolCallId: string;
      question: string;
      options: { label: string; description?: string }[];
      answer?: string;
    };

export type MessageStatus = "streaming" | "done" | "error" | "stopped";

export interface RouteNote {
  by: "mention" | "jev" | "lead" | "everyone" | "handoff";
  confidence?: number;
}

export interface ChatMessage {
  id: string;
  conversationId: ConversationId;
  role: "user" | "bot" | "notice";
  botId?: string;
  createdAt: string;
  status: MessageStatus;
  parts: Part[];
  model?: string;
  usage?: { input: number; output: number; costUsd: number | null };
  route?: RouteNote;
  error?: string;
}

export interface ConversationSummary {
  id: ConversationId;
  lastMessage?: { text: string; createdAt: string; author: string };
  running: string[];
  unread: number;
}

export interface ModelOption {
  id: string;
  label: string;
  provider: string;
  context: number;
  tools: boolean;
  reasoning: boolean;
  vision: boolean;
  inputPerM: number | null;
  outputPerM: number | null;
  live: boolean;
}

export interface AppStatus {
  mock: boolean;
  keys: {
    nebius: boolean;
    ollama?: boolean;
    openai?: boolean;
    anthropic?: boolean;
    gemini?: boolean;
    github?: boolean;
    tavily: boolean;
    jev: boolean;
    browserbase: boolean;
    composio: boolean;
  };
  dataDir: string;
}

/** Events the server pushes to the browser over one SSE stream. */
export type ServerEvent =
  | { type: "message"; message: ChatMessage }
  | { type: "delta"; conversationId: ConversationId; messageId: string; partIndex: number; kind: "text" | "reasoning"; delta: string }
  | { type: "running"; conversationId: ConversationId; botIds: string[] }
  | { type: "bots-changed" }
  | { type: "rooms-changed" }
  | { type: "memory-changed"; botId: string }
  | { type: "browser-session"; botId: string; liveUrl: string | null }
  | { type: "connections-changed" }
  | { type: "tasks-changed" }
  | { type: "approvals-changed" }
  | { type: "schedules-changed" };

/** An app from Composio's catalog, with this install's connection state. */
export interface ComposioApp {
  slug: string;
  name: string;
  logo?: string;
  connected: boolean;
}

/** A remote MCP server you added. The token never leaves the server. */
export interface McpServer {
  id: string;
  name: string;
  url: string;
  hasToken: boolean;
  headerNames: string[];
}

export interface ConnectionsState {
  composio: { enabled: boolean; apps: ComposioApp[]; error?: string };
  mcpServers: McpServer[];
}

/** Something a bot can be given access to. */
export interface ConnectionOption {
  id: string;
  name: string;
  kind: "composio" | "mcp";
  logo?: string;
}

// ── OpenCrewBot 2.0 Autonomous Workforce Types (Modules A–J) ─────────────

export type MemoryScope = "bot" | "room" | "project" | "user";

export interface MemoryProvenanceEntry {
  id: string;
  scope: MemoryScope;
  targetId: string;
  note: string;
  reason: string;
  author: string;
  createdAt: string;
}

export type TaskStatus =
  | "pending"
  | "running"
  | "awaiting_approval"
  | "completed"
  | "failed"
  | "cancelled"
  | "rejected";

export interface TaskStep {
  id: string;
  title: string;
  description: string;
  assignedBotId: string;
  assignedBotName: string;
  skill?: string;
  dependsOn: string[];
  parallelGroup?: string;
  status: TaskStatus;
  requiresApproval: boolean;
  approvalId?: string;
  retries: number;
  maxRetries: number;
  timeoutMs: number;
  startedAt?: string;
  completedAt?: string;
  output?: string;
  error?: string;
  simulated?: boolean;
}

export interface TaskRun {
  id: string;
  title: string;
  instruction: string;
  roomId?: string;
  status: TaskStatus;
  createdAt: string;
  startedAt?: string;
  completedAt?: string;
  steps: TaskStep[];
  consolidatedOutput?: string;
  error?: string;
  totalTokens?: number;
  estimatedCostUsd?: number;
}

export interface SkillDefinition {
  id: string;
  name: string;
  category: string;
  description: string;
  tools: string[];
  instructions: string;
  builtIn: boolean;
}

export interface ApprovalRecord {
  id: string;
  taskId?: string;
  stepId?: string;
  botId: string;
  botName: string;
  actionName: string;
  actionType: string;
  preview: string;
  payload: Record<string, unknown>;
  permissionLevel: ApprovalMode;
  status: "pending" | "approved" | "rejected" | "cancelled";
  decidedBy?: string;
  decidedAt?: string;
  createdAt: string;
  executed: boolean;
  executionResult?: string;
}

export interface ScheduleWorkflow {
  id: string;
  name: string;
  instruction: string;
  intervalMinutes: number;
  cronLabel: string;
  enabled: boolean;
  lastRunAt?: string;
  nextRunAt?: string;
  lastStatus?: "completed" | "failed" | "running";
  lastError?: string;
  history: Array<{
    runId: string;
    startedAt: string;
    completedAt?: string;
    status: "completed" | "failed";
    summary: string;
    error?: string;
  }>;
}

export interface IntegrationStatus {
  id: string;
  name: string;
  kind: "live" | "simulated" | "hybrid";
  configured: boolean;
  description: string;
  capabilities: string[];
}