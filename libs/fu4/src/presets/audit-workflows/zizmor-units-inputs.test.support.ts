import { Effect, Option } from "effect";

import type { Fu4Config, InputKind, RuleContext } from "#/config/index.ts";
import type { Fu4Error } from "#/errors.ts";
import { lintText } from "#/lint-text.test.support.ts";
import type { AuditInput, WorkflowInput } from "#/presets/audit-workflows/input-model.ts";
import { defineRule } from "#/rule/index.ts";

import { inputOf } from "./input.ts";
import type { Outcome } from "./zizmor-units.test.support.ts";

export { INPUT_KIND } from "#/config/index.ts";

/** Effect that runs one ported zizmor case and yields its outcome. */
export type Checked = Effect.Effect<Outcome, Fu4Error>;

/**
 * Audit inputs that the capturing rule saw, by file path.
 * @hime5 fu4.test.zizmor-units-inputs.captured
 */
const captured = new Map<string, AuditInput>();

/**
 * Rule that records the audit input fu4 builds for each linted file, so tests can inspect it.
 * @hime5 fu4.test.zizmor-units-inputs.capture
 */
const capture = defineRule({
  meta: { description: "Keeps the audit input fu4 builds", kinds: ["workflow", "action"] },
  check: (context: RuleContext) =>
    Effect.sync(() => {
      for (const input of Option.toArray(inputOf(context.kind)(context.filename)(context.source))) {
        captured.set(context.filename, input);
      }
    }),
});

/**
 * Config that turns on only the capturing rule.
 * @hime5 fu4.test.zizmor-units-inputs.config
 */
const CONFIG: Fu4Config = {
  plugins: { capture: { rules: { capture } } },
  rules: { "capture/capture": "error" },
};

/** Workflow or action text to lint, with its root, path and kind. */
export interface Lintable {
  readonly root: string;
  readonly path: string;
  readonly kind: InputKind;
  readonly text: string;
}

/**
 * Failure message for a test when fu4 produced no audit input for the file.
 * @hime5 fu4.test.zizmor-units-inputs.not-built
 */
export const NOT_BUILT = "fu4 built no input";

/** Lints a text with the capturing rule and returns the audit input fu4 built for it. */
export const inputFor = Effect.fn("inputFor")(function* inputFor(lintable: Lintable) {
  yield* lintText({ ...lintable, config: CONFIG });
  return Option.fromNullishOr(captured.get(lintable.path));
});

/** Keeps an audit input only when it is a workflow. */
export const workflowOf = (input: AuditInput): Option.Option<WorkflowInput> => {
  if (input.kind === "workflow") {
    return Option.some(input);
  }
  return Option.none();
};

/**
 * Runs the cases one at a time, since they share the captured inputs.
 * @hime5 fu4.test.zizmor-units-inputs.sequential
 */
export const SEQUENTIAL = { concurrency: 1 } as const;
