import { Array, Effect, Option, Predicate, Schedule, Schema, pipe } from "effect";

/**
 * Provider name recorded on Workers AI spans.
 * @hime5 workers-otel.workers-tracing-workers-ai.provider
 */
const PROVIDER = "cloudflare.workers_ai";

/**
 * AI Gateway used when the call names none.
 * @hime5 workers-otel.workers-tracing-workers-ai.default-gateway
 */
const DEFAULT_GATEWAY = "default";

/**
 * Workers AI error code for exceeded capacity, the one error retried.
 * @hime5 workers-otel.workers-tracing-workers-ai.out-of-capacity
 */
const OUT_OF_CAPACITY = "3040";

/**
 * Pattern of the four-digit code at the start of a Workers AI error message.
 * @hime5 workers-otel.workers-tracing-workers-ai.error-code
 */
const ERROR_CODE = /(?<!\d)(?<code>\d{4}): /u;

/**
 * How many retries a call out of capacity gets.
 * @hime5 workers-otel.workers-tracing-workers-ai.retry-times
 */
const RETRY_TIMES = 4;

/**
 * First delay of the exponential backoff between retries.
 * @hime5 workers-otel.workers-tracing-workers-ai.retry-base
 */
const RETRY_BASE = "2 seconds";

/**
 * Finish reasons of an answer that was not cut off.
 * @hime5 workers-otel.workers-tracing-workers-ai.complete-reasons
 */
const COMPLETE_REASONS: ReadonlySet<string> = new Set(["stop", "tool_calls"]);

/**
 * Log event name of a failed call for each operation.
 * @hime5 workers-otel.workers-tracing-workers-ai.exception-events
 */
const EXCEPTION_EVENTS = {
  chat: "gen_ai.client.inference.exception",
  embeddings: "gen_ai.client.embeddings.exception",
  decision: "gen_ai.client.decision.exception",
} as const;

/** Kind of Workers AI call: chat, embeddings or decision. */
export type Operation = keyof typeof EXCEPTION_EVENTS;

/** Schema base for tagged errors. */
const taggedError = Schema.TaggedError;

export class WorkersAiError extends taggedError<
  WorkersAiError,
  { readonly brand: unique symbol }
>()("WorkersAiError", {
  errorType: Schema.String,
  outOfCapacity: Schema.Boolean,
  cause: Schema.Unknown,
}) {}

/** Error body the Workers AI API returns, with its codes. */
const ApiErrors = Schema.Struct({
  errors: Schema.NonEmptyArray(Schema.Struct({ code: Schema.Finite })),
});

/** One choice of a chat answer, by why it finished. */
const Choice = Schema.Struct({ finish_reason: Schema.String });

/** Optional token count of the usage. */
const Tokens = Schema.optional(Schema.Finite);

/** Input and output token counts of an answer. */
const Usage = Schema.Struct({ prompt_tokens: Tokens, completion_tokens: Tokens });

/** Parts of a Workers AI answer that the span records. */
const Answer = Schema.Struct({
  choices: Choice.pipe(Schema.Array, Schema.optional),
  usage: Schema.optional(Usage),
});

/** Reads an API error body if the failure is one. */
const decodeApiErrors = Schema.decodeUnknownOption(ApiErrors);

/** Reads the recorded parts of an answer if it has them. */
const decodeAnswer = Schema.decodeUnknownOption(Answer);

/** Takes the error code out of an error message. */
const messageCode = ({ message }: Readonly<Pick<Error, "message">>): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(ERROR_CODE.exec(message)),
    Option.flatMap(({ groups }) => Option.fromNullishOr(groups)),
    Option.flatMap(({ code }) => Option.fromNullishOr(code)),
  );

/**
 * Gives the error type of a failed call: the API code, the code in the message, the error name, or
 * _OTHER.
 */
const errorTypeOf = (cause: unknown): string =>
  pipe(
    decodeApiErrors(cause),
    Option.map(({ errors: [{ code }] }) => `${code}`),
    Option.orElse(() =>
      pipe(Option.liftPredicate(cause, Predicate.isError), Option.flatMap(messageCode)),
    ),
    Option.orElse(() =>
      pipe(
        Option.liftPredicate(cause, Predicate.isError),
        Option.map(({ name }) => name),
      ),
    ),
    Option.getOrElse(() => "_OTHER"),
  );

/** Exception attributes of a failure that is an Error. */
const exceptionOf = (cause: unknown): Readonly<Record<string, string>> =>
  pipe(
    Option.liftPredicate(cause, Predicate.isError),
    Option.match({
      onNone: () => ({}),
      onSome: ({ name, message }) => ({ "exception.type": name, "exception.message": message }),
    }),
  );

/** Span or log attributes by key. */
type Attributes = Readonly<Record<string, unknown>>;

/** Single attribute when its value is present, else none. */
const attribute = <Value>(key: string, value: Option.Option<Value>): Attributes =>
  pipe(value, Option.match({ onNone: () => ({}), onSome: (present) => ({ [key]: present }) }));

/** Why each choice of an answer finished. */
const finishReasons = ({ choices }: typeof Answer.Type): Option.Option<readonly string[]> =>
  pipe(
    Option.fromUndefinedOr(choices),
    Option.map(Array.map(({ finish_reason }) => finish_reason)),
  );

/** Token usage of an answer, if given. */
const usageOf = ({ usage }: typeof Answer.Type): Option.Option<typeof Usage.Type> =>
  Option.fromUndefinedOr(usage);

/** GenAI semantic convention attributes of an answer: finish reasons and token usage. */
const answerAttributes = (answer: typeof Answer.Type): Attributes => ({
  ...attribute("gen_ai.response.finish_reasons", finishReasons(answer)),
  ...attribute(
    "gen_ai.usage.input_tokens",
    pipe(
      usageOf(answer),
      Option.flatMap(({ prompt_tokens }) => Option.fromUndefinedOr(prompt_tokens)),
    ),
  ),
  ...attribute(
    "gen_ai.usage.output_tokens",
    pipe(
      usageOf(answer),
      Option.flatMap(({ completion_tokens }) => Option.fromUndefinedOr(completion_tokens)),
    ),
  ),
});

/** Tells whether any choice stopped for a reason other than completion. */
const isCutOff = (answer: typeof Answer.Type): boolean =>
  pipe(finishReasons(answer), Option.exists(Array.some((reason) => !COMPLETE_REASONS.has(reason))));

/** Metadata attached to a call through the AI Gateway. */
export type GatewayMetadata = Readonly<Record<string, string>>;

/** Options a Workers AI binding call gets to route it through an AI Gateway. */
export interface GatewayOptions {
  readonly gateway: Readonly<{ id: string; metadata: GatewayMetadata }>;
}

/**
 * Workers AI call to trace: its operation, model, caller, gateway, prompt name and the binding
 * call.
 */
export interface WorkersAiCall<Output> {
  readonly operation: Operation;
  readonly model: string;
  readonly caller: string;
  readonly gateway?: string;
  readonly prompt?: string;
  readonly call: (options: GatewayOptions) => PromiseLike<Output>;
}

/** GenAI semantic convention attributes of the request. */
const requestAttributes = ({
  operation,
  model,
  prompt,
}: Readonly<Pick<WorkersAiCall<unknown>, "model" | "operation" | "prompt">>): Attributes => ({
  "gen_ai.operation.name": operation,
  "gen_ai.provider.name": PROVIDER,
  "gen_ai.request.model": model,
  ...attribute("gen_ai.prompt.name", Option.fromUndefinedOr(prompt)),
});

/**
 * Gateway metadata carrying the current trace id, so gateway logs join the trace.
 * @hime5 workers-otel.workers-tracing-workers-ai.trace-id-of
 */
const traceIdOf: Effect.Effect<GatewayMetadata> = Effect.currentSpan.pipe(
  Effect.map(({ traceId }) => ({ trace_id: traceId })),
  Effect.orElseSucceed(() => ({})),
);

/** Routes a call through a gateway with the caller and trace id as metadata. */
const gatewayOptions = (caller: string, gateway: string): Effect.Effect<GatewayOptions> =>
  traceIdOf.pipe(
    Effect.map((trace) => ({ gateway: { id: gateway, metadata: { caller, ...trace } } })),
  );

/** Records an answer's attributes on the span and warns when it was cut off. */
const recordAnswer =
  (attributes: Attributes) =>
  (output: unknown): Effect.Effect<void> =>
    pipe(
      decodeAnswer(output),
      Option.match({
        onNone: () => Effect.void,
        onSome: (answer) => {
          const answered = answerAttributes(answer);
          const recorded = Effect.annotateCurrentSpan(answered);
          if (!isCutOff(answer)) {
            return recorded;
          }
          return recorded.pipe(
            Effect.andThen(Effect.logWarning("Workers AI cut the answer off")),
            Effect.annotateLogs({ ...attributes, ...answered }),
          );
        },
      }),
    );

/**
 * Runs a Workers AI call in a GenAI client span, retrying while out of capacity and recording
 * errors and answer usage.
 */
export const runWorkersAi = <Output>({
  call,
  caller,
  gateway = DEFAULT_GATEWAY,
  ...request
}: WorkersAiCall<Output>): Effect.Effect<Output, WorkersAiError> => {
  const attributes = requestAttributes(request);
  return gatewayOptions(caller, gateway).pipe(
    Effect.flatMap((options) =>
      Effect.tryPromise({
        try: () => Promise.resolve(call(options)),
        catch: (cause) => {
          const errorType = errorTypeOf(cause);
          return WorkersAiError.make({
            errorType,
            outOfCapacity: errorType === OUT_OF_CAPACITY,
            cause,
          });
        },
      }),
    ),
    Effect.tapError(({ errorType, cause }) =>
      Effect.logWarning(EXCEPTION_EVENTS[request.operation]).pipe(
        Effect.annotateLogs({ ...attributes, ...exceptionOf(cause), "error.type": errorType }),
      ),
    ),
    Effect.retry({
      schedule: Schedule.exponential(RETRY_BASE),
      times: RETRY_TIMES,
      while: ({ outOfCapacity }) => outOfCapacity,
    }),
    Effect.tapError(({ errorType }) => Effect.annotateCurrentSpan("error.type", errorType)),
    Effect.tap(recordAnswer(attributes)),
    Effect.withSpan(`${request.operation} ${request.model}`, { kind: "client", attributes }),
  );
};
