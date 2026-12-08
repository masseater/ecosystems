import { Array as Arr, Boolean as Bool, Match, pipe } from "effect";

import type { Audit, Drafts } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { atRaw, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { parsedFenced, spanLocation, supportsTemplates } from "#/presets/audit-workflows/raw.ts";
import type { ContextExpr, Spanned } from "#/presets/expression-tree/index.ts";

/** Counts the secret references inside a workflow expression. */
export type Count = (spanned: Spanned) => number;

/**
 * Definition of an audit that counts calls of one function with a secret argument, with its
 * identifier, description, message and how to count inside contexts.
 */
export interface SecretCounter {
  readonly ident: string;
  readonly desc: string;
  readonly message: string;
  readonly func: string;
  readonly hits: (arg: Spanned) => boolean;
  readonly context: (count: Count) => (expr: ContextExpr) => number;
}

/**
 * Zero, the count for an expression without the secret call and the start of a sum.
 * @hime5 fu4.secret-count.none
 */
const NONE = 0;

/**
 * Count for a single matching call.
 * @hime5 fu4.secret-count.one
 */
const ONE = 1;

/** Counter for expression kinds that can never hold a secret call. */
const none = (): number => NONE;

/** Sums the count over a list of expressions. */
export const total =
  (count: Count) =>
  (items: readonly Spanned[]): number =>
    Arr.reduce(items, NONE, (sum, item) => sum + count(item));

/**
 * Builds a counter that walks an expression tree and counts each call of the audited function that
 * receives a secret.
 */
const counted = ({ func, hits, context }: SecretCounter): Count => {
  const count: Count = (spanned) =>
    Match.value(spanned.expr).pipe(
      Match.discriminatorsExhaustive("type")({
        literal: none,
        star: none,
        identifier: none,
        call: (expr) =>
          Bool.match(expr.func === func && pipe(expr.args, Arr.some(hits)), {
            onTrue: () => ONE,
            onFalse: () => total(count)(expr.args),
          }),
        index: (expr) => count(expr.inner),
        not: (expr) => count(expr.inner),
        context: context(count),
        binary: (expr) => count(expr.lhs) + count(expr.rhs),
      }),
    );
  return count;
};

/**
 * Turns a counter definition into an audit that reports one finding per matching call in each
 * template expression of a workflow.
 */
export const secretAudit = (counter: SecretCounter): Audit => {
  const meta = { ident: counter.ident, desc: counter.desc } as const;
  const count = counted(counter);
  return {
    ...meta,
    raw: (input): Drafts => {
      if (!supportsTemplates(input)) {
        return [];
      }
      return Arr.flatMap(parsedFenced(input), (span) =>
        Array.from({ length: count(span.parsed) }, () =>
          pipe(
            finding(meta),
            confidence(SEVERITY.high),
            severity(SEVERITY.medium),
            atRaw(spanLocation(input)(counter.message)(span)),
          ),
        ),
      );
    },
  };
};
