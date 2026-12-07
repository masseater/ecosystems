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

/**
 * Fields of a hook input schema: the common fields, the literal event name and the event's own
 * fields.
 */
export type EventFields<Name extends string, Fields extends Schema.Struct.Fields> = BaseFields & {
  readonly hook_event_name: Schema.Literal<Name>;
} & Fields;

/** Builds the input schema of a hook event from its name and own fields, named after the event. */
export const event = <Name extends string, Fields extends Schema.Struct.Fields>(
  name: Name,
  fields: Fields,
): Schema.Struct<EventFields<Name, Fields>> =>
  Schema.Struct({ ...baseFields, hook_event_name: Schema.Literal(name), ...fields }).annotate({
    identifier: `${name}Input`,
  });

/** Optional field naming the MCP server a tool call went to. */
export const OptionalMcpServer = Schema.optionalKey(McpServerProvenance);

/**
 * Optional field telling where a submitted prompt came from, such as the user, the SDK or a
 * scheduled wakeup.
 */
export const PromptSource = Schema.Literals([
  "user",
  "sdk",
  "system",
  "loop_wakeup",
  "schedule_wakeup",
  "poll_event",
]).pipe(Schema.optionalKey);

/** One tool call in a batch reported to a hook, with its response when it has finished. */
export const BatchedToolCall = Schema.Struct({
  tool_name: Schema.String,
  tool_input: Schema.Unknown,
  tool_use_id: Schema.String,
  tool_response: Schema.optionalKey(Schema.Unknown),
});

/** Skill invocation reported to a hook, given as its command text. */
export const SkillCommand = Schema.Struct({ command: Schema.String });

/**
 * Fields every tool-related hook input carries: tool name, input, call id and the MCP server.
 * @hime5 agent-effect-plugins.event-parts.tool-call
 */
export const toolCall = {
  tool_name: Schema.String,
  tool_input: Schema.Unknown,
  tool_use_id: Schema.String,
  mcp_server: OptionalMcpServer,
};

/**
 * Fields reported when the model changes: both models, context size, cache state and estimated
 * cache write cost.
 * @hime5 agent-effect-plugins.event-parts.model-switch
 */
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

/**
 * Fields of a stop hook input: whether a stop hook is already active, the last reply and background
 * tasks and crons still running.
 * @hime5 agent-effect-plugins.event-parts.stopping
 */
export const stopping = {
  stop_hook_active: Schema.Boolean,
  last_assistant_message: OptionalString,
  background_tasks: BackgroundTaskSummary.pipe(Schema.Array, Schema.optionalKey),
  session_crons: SessionCronSummary.pipe(Schema.Array, Schema.optionalKey),
};

/**
 * Fields identifying a subagent by id and type.
 * @hime5 agent-effect-plugins.event-parts.subagent
 */
export const subagent = { agent_id: Schema.String, agent_type: Schema.String };

/**
 * Fields describing a task and the teammate and team it belongs to.
 * @hime5 agent-effect-plugins.event-parts.task
 */
export const task = {
  task_id: Schema.String,
  task_subject: Schema.String,
  task_description: OptionalString,
  teammate_name: OptionalString,
  team_name: OptionalString,
};

/** Input schema of the hook run when a subagent starts, checked against the SDK type. */
export const subagentStart = Schema.Struct({
  ...baseFields,
  hook_event_name: Schema.Literal("SubagentStart"),
  ...subagent,
}) satisfies Decodes<SubagentStartHookInput>;

/**
 * Input schema of the hook run when a subagent stops, with its stopping state and transcript path,
 * checked against the SDK type.
 */
export const subagentStop = Schema.Struct({
  ...baseFields,
  hook_event_name: Schema.Literal("SubagentStop"),
  ...stopping,
  ...subagent,
  agent_transcript_path: Schema.String,
}) satisfies Decodes<SubagentStopHookInput>;
