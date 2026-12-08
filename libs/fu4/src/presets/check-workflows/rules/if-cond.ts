import { Option, Result, String as Str, pipe } from "effect";

import type { Position } from "#/config/index.ts";
import { NOOP, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { isConstant, parse } from "#/presets/expression/index.ts";
import { quote } from "#/presets/text/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Opening delimiter of an expression placeholder.
 * @hime5 fu4.check-if-cond.open
 */
const OPEN = "${{";

/**
 * Closing delimiter of an expression placeholder.
 * @hime5 fu4.check-if-cond.close
 */
const CLOSE = "}}";

/**
 * Index where a condition must begin its placeholder to have no text before it.
 * @hime5 fu4.check-if-cond.start
 */
const START = 0;

/**
 * Piece count from splitting on the opening delimiter when a condition holds exactly one
 * placeholder.
 * @hime5 fu4.check-if-cond.single
 */
const SINGLE = 2;

/** Reports a condition whose expression is constant, so the if section serves no purpose. */
const checkExpression =
  (fail: Fail) =>
  (at: Position, input: string): void => {
    const trimmed = Str.trim(input);
    const constant = pipe(
      parse(`${trimmed}${CLOSE}`).result,
      Result.getSuccess,
      Option.exists(isConstant),
    );
    if (constant) {
      fail(at, `constant expression ${quote(trimmed)} in condition. remove the if: section`);
    }
  };

/**
 * Reports a condition with text around its placeholder, which makes it always true, and otherwise
 * checks the expression inside.
 */
const checkPlaceholder =
  (fail: Fail) =>
  (condition: Text, start: number, end: number): void => {
    const { value } = condition;
    const extra =
      start > START || end + CLOSE.length < value.length || Str.split(OPEN)(value).length > SINGLE;
    if (extra) {
      fail(
        condition,
        `if: condition ${quote(value)} is always evaluated to true because extra characters are around \${{ }}`,
      );
      return;
    }
    checkExpression(fail)(condition, Str.slice(start + OPEN.length, end)(value));
  };

/** Checks an optional if condition, written with or without a placeholder. */
const checkCondition =
  (fail: Fail) =>
  (condition: Text | undefined): void => {
    for (const found of Option.toArray(Option.fromNullishOr(condition))) {
      Option.match(Option.all([Str.indexOf(OPEN)(found.value), Str.indexOf(CLOSE)(found.value)]), {
        onNone: () => {
          checkExpression(fail)(found, found.value);
        },
        onSome: ([start, end]) => {
          checkPlaceholder(fail)(found, start, end);
        },
      });
    }
  };

/**
 * Actionlint check that reports if conditions that are always true or constant.
 * @hime5 fu4.check-if-cond.rule
 */
export const ifCond = workflowRule({
  description: "Reports if: conditions that are always true or constant",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#if-cond-constant",
  visitor: (fail): Visitor => ({
    ...NOOP,
    jobPre: (job): void => {
      checkCondition(fail)(job.condition);
      for (const snapshot of Option.toArray(Option.fromNullishOr(job.snapshot))) {
        checkCondition(fail)(snapshot.condition);
      }
    },
    step: (step): void => {
      checkCondition(fail)(step.condition);
    },
  }),
});
