/** @hime5 node-repo.types.role */
export type Role = "user" | "assistant";

/** @hime5 node-repo.types.tool-use */
export interface ToolUse {
  readonly tool_use_id: string;
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
}

/** @hime5 node-repo.types.tool-result */
export interface ToolResult {
  readonly tool_use_id: string;
  readonly text: string;
  readonly isError: boolean;
}

/** @hime5 node-repo.types.message */
export interface Message {
  readonly role: Role;
  readonly text: string;
  readonly toolUses: readonly ToolUse[];
  readonly toolResults: readonly ToolResult[];
}

/** @hime5 node-repo.types.tool-call */
export interface ToolCall {
  readonly id: string;
  readonly tool_use_id: string;
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
  readonly callIndex: number;
  readonly resultIndex: number;
  readonly resultChars: number;
  readonly isError: boolean;
  readonly pinned: boolean;
}

/** @hime5 node-repo.types.history-tool-call */
export interface HistoryToolCall {
  readonly id: string;
  readonly tool: string;
  readonly input: string;
  readonly result: string;
}

/** @hime5 node-repo.types.history-entry */
export interface HistoryEntry {
  readonly index: number;
  readonly role: Role;
  readonly text: string;
  readonly tool_calls?: readonly HistoryToolCall[] | readonly string[];
}

/** @hime5 node-repo.types.compaction-state */
export interface CompactionState {
  readonly context: string;
  readonly goal: string;
  readonly history: readonly HistoryEntry[];
}

/** @hime5 node-repo.types.fitted-state */
export interface FittedState {
  readonly state: CompactionState;
  readonly tokens: number;
  readonly stage: string;
}

/** @hime5 node-repo.types.fit-options */
export interface FitOptions {
  readonly maxStateTokens: number;
  readonly preserveRecentMessages: number;
  readonly goal: string;
}
