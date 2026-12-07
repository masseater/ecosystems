/** Who wrote a message: the person or the assistant. */
export type Role = "user" | "assistant";

/** A tool the assistant called, with its inputs. */
export interface ToolUse {
  readonly tool_use_id: string;
  readonly tool: string;
  readonly input: Readonly<Record<string, unknown>>;
}

/** What a tool call returned and whether it failed. */
export interface ToolResult {
  readonly tool_use_id: string;
  readonly text: string;
  readonly isError: boolean;
}

/** One message of a conversation with its text, tool calls and tool results. */
export interface Message {
  readonly role: Role;
  readonly text: string;
  readonly toolUses: readonly ToolUse[];
  readonly toolResults: readonly ToolResult[];
}

/** A tool call paired with its result, with where each sits in the conversation. */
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

/** A tool call as the compaction history shows it, with its result replaced by a note. */
export interface HistoryToolCall {
  readonly id: string;
  readonly tool: string;
  readonly input: string;
  readonly result: string;
}

/** One message as the compaction history shows it. */
export interface HistoryEntry {
  readonly index: number;
  readonly role: Role;
  readonly text: string;
  readonly tool_calls?: readonly HistoryToolCall[] | readonly string[];
}

/** What the model sees when it decides what to keep: the context, the goal and the history. */
export interface CompactionState {
  readonly context: string;
  readonly goal: string;
  readonly history: readonly HistoryEntry[];
}

/** A compaction state that fits the budget, with its size and how much it had to be shortened. */
export interface FittedState {
  readonly state: CompactionState;
  readonly tokens: number;
  readonly stage: string;
}

/**
 * How large the compaction state may be, how many recent messages stay whole and the stated goal.
 */
export interface FitOptions {
  readonly maxStateTokens: number;
  readonly preserveRecentMessages: number;
  readonly goal: string;
}
