import { Array as Arr, Option, pipe } from "effect";

import type { Audit } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { atRaw, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import {
  annotated,
  primary,
  rootLocation,
  subfeatureLocation,
} from "#/presets/audit-workflows/location.ts";
import { parsedFenced, supportsTemplates } from "#/presets/audit-workflows/raw.ts";
import { asBoolean, childrenOf, consteval } from "#/presets/expression-tree/index.ts";
import type { Spanned } from "#/presets/expression-tree/index.ts";
import { subfeatureOf } from "#/presets/subfeature/index.ts";

/**
 * Identifier and summary of the audit for a && b || c expressions whose b can be falsy.
 * @hime5 fu4.unsound-ternary.meta
 */
const meta = { ident: "unsound-ternary", desc: "unsound pseudo-ternary expression" } as const;

/** Tells whether an expression evaluates to a constant without any context. */
const isConstant = (spanned: Spanned): boolean => Option.isSome(consteval(spanned.expr));

/** Tells whether an expression always evaluates to a falsy value. */
const isFalsy = (spanned: Spanned): boolean =>
  Option.exists(consteval(spanned.expr), (value) => !asBoolean(value));

/** Flattens a chain of or operators into its operands. */
const orOperands = (spanned: Spanned): readonly Spanned[] => {
  const { expr } = spanned;
  if (!isConstant(spanned) && expr.type === "binary" && expr.op === "or") {
    return [...orOperands(expr.lhs), ...orOperands(expr.rhs)];
  }
  return [spanned];
};

/**
 * Number of trailing or operands that are the else value and cannot be a true value.
 * @hime5 fu4.unsound-ternary.last
 */
const LAST = 1;

/**
 * Operand count of an expression with no or chain to inspect.
 * @hime5 fu4.unsound-ternary.single
 */
const SINGLE = 1;

/**
 * Label placed on the falsy true value of a pseudo-ternary.
 * @hime5 fu4.unsound-ternary.annotation
 */
const ANNOTATION = pipe(
  rootLocation(""),
  annotated("pseudo-ternary has falsy true value"),
  primary,
);

/**
 * Returns the true value of a cond && value operand when it is always falsy, which makes the or
 * fall through.
 */
const falsyTrueValue = (operand: Spanned): readonly Spanned[] => {
  const { expr } = operand;
  if (expr.type === "binary" && expr.op === "and" && isFalsy(expr.rhs)) {
    return [expr.rhs];
  }
  return [];
};

/** Finds every falsy true value in an expression and its subexpressions. */
const unsoundTrueValues = (spanned: Spanned): readonly Spanned[] => {
  if (isConstant(spanned)) {
    return [];
  }
  const operands = orOperands(spanned);
  if (operands.length > SINGLE) {
    const falsy = pipe(operands, Arr.dropRight(LAST), Arr.flatMap(falsyTrueValue));
    return [...falsy, ...pipe(operands, Arr.flatMap(unsoundTrueValues))];
  }
  return pipe(childrenOf(spanned.expr), Arr.flatMap(unsoundTrueValues));
};

/**
 * Audit that flags pseudo-ternaries whose true branch is falsy, so they always yield the else
 * branch.
 * @hime5 fu4.unsound-ternary.audit
 */
export const unsoundTernary: Audit = {
  ...meta,
  raw: (input) => {
    if (!supportsTemplates(input)) {
      return [];
    }
    const locate = subfeatureLocation(input.document);
    return Arr.flatMap(parsedFenced(input), (span) =>
      Arr.map(unsoundTrueValues(span.parsed), (value) => {
        const at = subfeatureOf(span.start + value.origin.start)(value.origin.raw);
        return pipe(
          finding(meta),
          confidence(SEVERITY.high),
          severity(SEVERITY.low),
          atRaw(locate(ANNOTATION, at)),
        );
      }),
    );
  },
};
