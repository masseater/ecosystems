import type { AgentQuery, AgentRequest } from "@r_masseater/masseater-utils/agent-query";
import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

const ATTEMPTS = 3;
/** @internal */
export const STEP_TIMEOUT = "30 minutes";

const taggedError = Schema.TaggedError;

/** @internal */
export class StepFailed extends taggedError<StepFailed, { readonly brand: unique symbol }>()(
  "StepFailed",
  { message: Schema.String },
) {}

/** @internal */
export interface StepSetup {
  readonly query: AgentQuery;
  readonly stateDirectory: string;
}

/** @internal */
export type StepRequest = Omit<AgentRequest, "schema">;

/** @internal */
export interface Step<Answer> {
  readonly stage: string;
  readonly request: StepRequest;
  readonly answer: Schema.Codec<Answer, unknown>;
  readonly verify: (answer: Answer) => Effect.Effect<Answer, string, RepositoryFiles>;
}

interface Rejection {
  readonly reason: string;
  readonly final: boolean;
}

const retryable = (reason: string): Rejection => ({ reason, final: false });

const overdue = (): Effect.Effect<never, Rejection> =>
  Effect.fail({ reason: `the agent did not answer within ${STEP_TIMEOUT}`, final: true });

const retryNote = (failures: readonly string[]): string =>
  pipe(
    Arr.last(failures),
    Option.match({
      onNone: () => "",
      onSome: (reason) =>
        `\n\nYour previous answer was rejected: ${reason} Answer again and fix that.`,
    }),
  );

const attempt = <Answer>(
  setup: StepSetup,
  { step, failures }: { readonly step: Step<Answer>; readonly failures: readonly string[] },
): Effect.Effect<Answer, Rejection, RepositoryFiles> =>
  Effect.gen(function* attempting() {
    const output = yield* setup
      .query({
        ...step.request,
        prompt: `${step.request.prompt}${retryNote(failures)}`,
        schema: Schema.toJsonSchemaDocument(step.answer).schema,
      })
      .pipe(
        Effect.mapError(retryable),
        Effect.timeoutOrElse({ duration: STEP_TIMEOUT, orElse: overdue }),
      );
    const answer = yield* Schema.decodeUnknownEffect(step.answer)(output).pipe(
      Effect.mapError((issue) =>
        retryable(`the answer does not match the schema: ${issue.message}`),
      ),
    );
    return yield* step.verify(answer).pipe(Effect.mapError(retryable));
  });

interface Attempted<Answer> {
  readonly answer: Option.Option<Answer>;
  readonly failures: readonly string[];
}

const attempts = <Answer>(
  setup: StepSetup,
  step: Step<Answer>,
): Effect.Effect<Attempted<Answer>, never, RepositoryFiles> => {
  const loop = (
    failures: readonly string[],
  ): Effect.Effect<Attempted<Answer>, never, RepositoryFiles> =>
    Effect.matchEffect(attempt(setup, { step, failures }), {
      onSuccess: (answer) =>
        Effect.succeed<Attempted<Answer>>({ answer: Option.some(answer), failures }),
      onFailure: ({ reason, final }) => {
        const failed = [...failures, reason];
        if (final || failed.length >= ATTEMPTS) {
          return Effect.succeed<Attempted<Answer>>({ answer: Option.none(), failures: failed });
        }
        return loop(failed);
      },
    });
  return loop(Arr.empty());
};

interface StepRecord<Answer> {
  readonly prompt: string;
  readonly failures: readonly string[];
  readonly answer?: Answer | undefined;
}

const recordOf = <Answer>(
  answer: Schema.Codec<Answer, unknown>,
): Schema.Codec<StepRecord<Answer>, string> =>
  Schema.fromJsonString(
    Schema.Struct({
      prompt: Schema.String,
      failures: Schema.Array(Schema.String),
      answer: Schema.optional(answer),
    }),
  );

const stateFileOf = <Answer>(
  setup: StepSetup,
  step: Step<Answer>,
): Effect.Effect<{ readonly key: string; readonly file: string }, never, RepositoryFiles> =>
  Effect.gen(function* stateFile() {
    const files = yield* RepositoryFiles;
    const hash = yield* files.hash(step.request.prompt);
    const key = `${step.stage}-${hash}`;
    return { key, file: files.join(setup.stateDirectory, `${key}.json`) };
  });

const savedAnswer = <Answer>(
  file: string,
  record: Schema.Codec<StepRecord<Answer>, string>,
): Effect.Effect<Option.Option<Answer>, never, RepositoryFiles> =>
  RepositoryFiles.pipe(
    Effect.flatMap((files) => files.readFile(file)),
    Effect.map((text) =>
      pipe(
        text,
        Option.flatMap(Schema.decodeUnknownOption(record)),
        Option.flatMap(({ answer }) => Option.fromUndefinedOr(answer)),
      ),
    ),
  );

const failedStep = (key: string, failures: readonly string[]): StepFailed =>
  StepFailed.make({
    message: `step ${key} failed ${String(ATTEMPTS)} times: ${Arr.join(failures, " / ")}`,
  });

/** @internal */
export const runStep = Effect.fn("runStep")(function* running<Answer>(
  setup: StepSetup,
  step: Step<Answer>,
) {
  const files = yield* RepositoryFiles;
  const record = recordOf(step.answer);
  const { key, file } = yield* stateFileOf(setup, step);
  const saved = yield* savedAnswer(file, record);
  if (Option.isSome(saved)) {
    return saved.value;
  }
  const { answer, failures } = yield* attempts(setup, step);
  const encoded = yield* Schema.encodeEffect(record)({
    prompt: step.request.prompt,
    failures,
    answer: Option.getOrUndefined(answer),
  }).pipe(Effect.orDie);
  yield* files.writeFile(file, encoded);
  return yield* Effect.fromOption(answer).pipe(Effect.mapError(() => failedStep(key, failures)));
});
