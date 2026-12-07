import { Context } from "effect";
import type { Effect } from "effect";

import type { JudgeError } from "./judge-error.ts";

/**
 * Outcome of asking a model whether a whole text contains a prompt injection, with the cost and
 * tokens the call used.
 */
export interface Verdict {
  readonly probability: number;
  readonly cost: number;
  readonly model: string;
  readonly inputTokens: number;
}

/**
 * Outcome of asking a model about several parts of a text at once, one injection probability per
 * part, with the call's cost and tokens.
 */
export interface Verdicts {
  readonly probabilities: readonly number[];
  readonly cost: number;
  readonly model: string;
  readonly inputTokens: number;
}

export class InjectionJudge extends Context.Service<
  InjectionJudge,
  {
    readonly verdictOf: (text: string, model: string) => Effect.Effect<Verdict, JudgeError>;
    readonly verdictsOf: (
      query: Readonly<{ text: string; parts: readonly string[]; model: string }>,
    ) => Effect.Effect<Verdicts, JudgeError>;
  }
>()("@r_masseater/injection-bisect/judge/judge/InjectionJudge") {}
