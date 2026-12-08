import type { EffortLevel, SDKMessage } from "@anthropic-ai/claude-agent-sdk";
import { Effect, Option, Schema, Stream, pipe } from "effect";

/**
 * Package specifier of the Claude Agent SDK, loaded lazily so repositories that never run agents
 * need not install it.
 * @hime5 node-repo.agent-query.sdk-package
 */
const SDK = "@anthropic-ai/claude-agent-sdk";

/**
 * Everything one agent run needs: working directory, prompt, answer schema, permitted tools, model,
 * effort and turn limit.
 * @internal
 */
export interface AgentRequest {
  readonly directory: string;
  readonly prompt: string;
  readonly schema: Readonly<Record<string, unknown>>;
  readonly tools: readonly string[];
  readonly allowed: readonly string[];
  readonly model: string;
  readonly effort: EffortLevel;
  readonly maxTurns: number;
}

/**
 * Runs one agent request and yields its structured answer, or a readable reason it failed, so
 * callers can swap in a fake.
 * @internal
 */
export type AgentQuery = (request: AgentRequest) => Effect.Effect<unknown, string>;

/**
 * Shape of the final SDK message that carries whether the run succeeded and the structured output.
 */
const ResultMessage = Schema.Struct({
  type: Schema.Literal("result"),
  subtype: Schema.String,
  is_error: Schema.Boolean,
  structured_output: Schema.optional(Schema.Unknown),
});

/** Decoded final message of an agent run. */
type Result = typeof ResultMessage.Type;

/** Picks the final result message out of the stream of SDK messages. */
const isResult = Schema.is(ResultMessage);

/** Turns a thrown value from the message stream into readable text for the error channel. */
const reasonOf = (failure: unknown): string => {
  if (failure instanceof Error) {
    return failure.message;
  }
  return String(failure);
};

/**
 * Imports the agent SDK on demand and fails with advice to add it to the root devDependencies when
 * it is missing.
 * @hime5 node-repo.agent-query.load-sdk
 */
const loadSdk = Effect.tryPromise({
  try: () => import("@anthropic-ai/claude-agent-sdk"),
  catch: () =>
    `${SDK} is not installed. Add it to the devDependencies of the repository root to run agents.`,
});

/**
 * Extracts the structured output from a successful final message, failing when the run errored or
 * returned nothing.
 */
const answerOf = (message: Result): Effect.Effect<unknown, string> => {
  if (message.is_error || message.subtype !== "success") {
    return Effect.fail(`the agent ended with ${message.subtype}`);
  }
  return Effect.fromOption(Option.fromUndefinedOr(message.structured_output)).pipe(
    Effect.mapError(() => "the agent returned no structured output"),
  );
};

/** Drains the SDK message stream and keeps only the last result message. */
const lastResult = (
  messages: AsyncIterable<SDKMessage>,
): Effect.Effect<Option.Option<Result>, string> =>
  pipe(Stream.fromAsyncIterable(messages, reasonOf), Stream.filter(isResult), Stream.runLast);

/**
 * Real implementation that runs a request through the Claude Agent SDK without asking permission,
 * loading settings or MCP servers, and returns its JSON answer.
 * @internal
 */
export const sdkAgentQuery: AgentQuery = Effect.fn("sdkAgentQuery")(function* querying(
  request: AgentRequest,
) {
  const sdk = yield* loadSdk;
  const messages = sdk.query({
    prompt: request.prompt,
    options: {
      cwd: request.directory,
      model: request.model,
      effort: request.effort,
      tools: [...request.tools],
      allowedTools: [...request.allowed],
      permissionMode: "dontAsk",
      settingSources: [],
      mcpServers: {},
      strictMcpConfig: true,
      persistSession: false,
      maxTurns: request.maxTurns,
      outputFormat: { type: "json_schema", schema: { ...request.schema } },
    },
  });
  const result = yield* lastResult(messages);
  const message = yield* Effect.fromOption(result).pipe(
    Effect.mapError(() => "the agent ended without a result"),
  );
  return yield* answerOf(message);
});
