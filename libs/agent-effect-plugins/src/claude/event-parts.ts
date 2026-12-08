import { Schema } from "effect";

import type { Decodes, SubagentStartHookInput, SubagentStopHookInput } from "./decodes.ts";
import {
  BackgroundTaskSummary,
  McpServerProvenance,
  OptionalString,
  SessionCronSummary,
  baseFields,
} from "./shared.ts";
import type { BaseFields } from "./shared.ts";

export type EventFields<Name extends string, Fields extends Schema.Struct.Fields> = BaseFields & {
  readonly hook_event_name: Schema.Literal<Name>;
} & Fields;

export const event = <Name extends string, Fields extends Schema.Struct.Fields>(
  name: Name,
  fields: Fields,
): Schema.Struct<EventFields<Name, Fields>> =>
  Schema.Struct({ ...baseFields, hook_event_name: Schema.Literal(name), ...fields }).annotate({
    identifier: `${name}Input`,
  });

export const OptionalMcpServer = Schema.optionalKey(McpServerProvenance);

export const PromptSource = Schema.Literals([
  "user",
  "sdk",
  "system",
  "loop_wakeup",
  "schedule_wakeup",
  "poll_event",
]).pipe(Schema.optionalKey);

export const BatchedToolCall = Schema.Struct({
  tool_name: Schema.String,
  tool_input: Schema.Unknown,
  tool_use_id: Schema.String,
  tool_response: Schema.optionalKey(Schema.Unknown),
});

export const SkillCommand = Schema.Struct({ command: Schema.String });

/** @hime5 agent-effect-plugins.event-parts.tool-call Fields every tool-related hook input carries: tool name, input, call id and the MCP server. */
export const toolCall = {
  tool_name: Schema.String,
  tool_input: Schema.Unknown,
  tool_use_id: Schema.String,
  mcp_server: OptionalMcpServer,
};

/** @hime5 agent-effect-plugins.event-parts.model-switch Fields reported when the model changes: both models, context size, cache state and estimated cache write cost. */
export const modelSwitch = {
  from_model: Schema.String,
  to_model: Schema.String,
  requested_model: Schema.String.pipe(Schema.NullOr),
  context_tokens: Schema.Finite,
  prompt_cache_warm: Schema.Boolean,
  cache_ttl: Schema.Literals(["5m", "1h"]),
  estimated_cache_write_usd: Schema.Finite,
  pricing: Schema.Literals(["configured", "catalog", "default"]),
};

/** @hime5 agent-effect-plugins.event-parts.stopping Fields of a stop hook input: whether a stop hook is already active, the last reply and background tasks and crons still running. */
export const stopping = {
  stop_hook_active: Schema.Boolean,
  last_assistant_message: OptionalString,
  background_tasks: BackgroundTaskSummary.pipe(Schema.Array, Schema.optionalKey),
  session_crons: SessionCronSummary.pipe(Schema.Array, Schema.optionalKey),
};

/** @hime5 agent-effect-plugins.event-parts.subagent Fields identifying a subagent by id and type. */
export const subagent = { agent_id: Schema.String, agent_type: Schema.String };

/** @hime5 agent-effect-plugins.event-parts.task Fields describing a task and the teammate and team it belongs to. */
export const task = {
  task_id: Schema.String,
  task_subject: Schema.String,
  task_description: OptionalString,
  teammate_name: OptionalString,
  team_name: OptionalString,
};

export const subagentStart = Schema.Struct({
  ...baseFields,
  hook_event_name: Schema.Literal("SubagentStart"),
  ...subagent,
}) satisfies Decodes<SubagentStartHookInput>;

export const subagentStop = Schema.Struct({
  ...baseFields,
  hook_event_name: Schema.Literal("SubagentStop"),
  ...stopping,
  ...subagent,
  agent_transcript_path: Schema.String,
}) satisfies Decodes<SubagentStopHookInput>;
