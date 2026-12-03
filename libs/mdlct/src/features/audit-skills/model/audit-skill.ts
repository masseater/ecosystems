import type { AgentQuery } from "@r_masseater/masseater-utils/agent-query";
import { Array as Arr, Effect, Match, Option, Schema, String as Str, pipe } from "effect";

import { readCached, writeCached, cacheKeyOf } from "./audit-cache.ts";
import { AUDIT_SCHEMA, AuditAnswerSchema, promptOf } from "./audit-prompt.ts";
import type { AuditAnswer, AuditInput } from "./audit-prompt.ts";

const AUDIT_MODEL = "claude-sonnet-5-5";
const AUDIT_EFFORT = "medium";
const AUDIT_MAX_TURNS = 5;
const AUDIT_TIMEOUT = "5 minutes";
const LINE_BREAK = "\n";
const START = 0;
const NO_TOOLS: readonly string[] = [];

/** @internal */
export interface AuditFinding {
  readonly rule: string;
  readonly file: string;
  readonly line: number;
  readonly message: string;
}

/** @internal */
export interface AuditTarget {
  readonly file: string;
  readonly directory: string;
}

const lineOfQuote = (text: string, quote: string): Option.Option<number> =>
  pipe(
    Option.liftPredicate(quote, Str.isNonEmpty),
    Option.flatMap((given) => Str.indexOf(given)(text)),
    Option.map((index) => pipe(text, Str.slice(START, index), Str.split(LINE_BREAK)).length),
  );

const findingsOf = (
  target: AuditTarget,
  input: AuditInput,
  answer: AuditAnswer,
): readonly AuditFinding[] =>
  Match.value(answer.verdict).pipe(
    Match.when("pass", (): readonly AuditFinding[] => []),
    Match.when("unknown", (): readonly AuditFinding[] => [
      {
        rule: input.rule.id,
        file: target.file,
        line: START,
        message: `undecided: ${answer.reason}`,
      },
    ]),
    Match.orElse(() =>
      pipe(
        answer.quotes,
        Arr.map((quote) => ({
          rule: input.rule.id,
          file: target.file,
          line: Option.getOrElse(lineOfQuote(input.text, quote), () => START),
          message: `${input.rule.message} "${quote}": ${answer.reason}`,
        })),
      ),
    ),
  );

const asked = Effect.fn("asked")(function* asked(
  query: AgentQuery,
  target: AuditTarget,
  input: AuditInput,
) {
  const output = yield* query({
    directory: target.directory,
    prompt: promptOf(input),
    schema: AUDIT_SCHEMA,
    tools: NO_TOOLS,
    allowed: NO_TOOLS,
    model: AUDIT_MODEL,
    effort: AUDIT_EFFORT,
    maxTurns: AUDIT_MAX_TURNS,
  });
  return yield* Schema.decodeUnknownEffect(AuditAnswerSchema)(output).pipe(
    Effect.mapError((error) => error.message),
  );
});

const unknownAnswer = (reason: string): AuditAnswer => ({ verdict: "unknown", quotes: [], reason });

/** @internal */
export interface AuditRequest {
  readonly query: AgentQuery;
  readonly cache: string;
  readonly target: AuditTarget;
  readonly input: AuditInput;
}

/** @internal */
export const auditSkill = Effect.fn("auditSkill")(function* auditSkill({
  query,
  cache,
  target,
  input,
}: AuditRequest) {
  const key = yield* cacheKeyOf(input, AUDIT_MODEL);
  const cached = yield* readCached(cache, key);
  const answer = yield* Option.match(cached, {
    onSome: Effect.succeed,
    onNone: () =>
      asked(query, target, input).pipe(
        Effect.timeout(AUDIT_TIMEOUT),
        Effect.tap((fresh) =>
          Effect.when(writeCached(cache, key, fresh), Effect.succeed(fresh.verdict !== "unknown")),
        ),
        Effect.catch((error) => Effect.succeed(unknownAnswer(String(error)))),
      ),
  });
  return findingsOf(target, input, answer);
});
