import { Array as Arr, Effect, pipe } from "effect";

import type {
  Diagnostic,
  InputKind,
  Project,
  Report,
  RuleContext,
  ScriptLanguage,
  Source,
} from "#/config/index.ts";
import { failedWith } from "#/errors.ts";
import type { Fu4Error } from "#/errors.ts";
import type { ActiveRule } from "#/rule/index.ts";

/**
 * One workflow or action file to check, with its parsed source, the rules that are on and the
 * project it belongs to.
 */
export interface FileInput {
  readonly path: string;
  readonly kind: InputKind;
  readonly source: Source;
  readonly rules: readonly ActiveRule[];
  readonly settings: Readonly<Record<string, unknown>>;
  readonly project: Project;
  readonly parseScript: (language: ScriptLanguage, text: string) => Source;
}

/**
 * Lets every rule on a file run at the same time, since rules only read the file and collect their
 * own reports.
 * @hime5 fu4.run.concurrent
 */
const CONCURRENT = { concurrency: "unbounded" } as const;

/**
 * Keeps a rule only when it checks this kind of input, treating rules that name no kinds as
 * workflow rules.
 */
const appliesTo =
  (kind: InputKind) =>
  ({ rule }: ActiveRule): boolean =>
    pipe(
      rule.meta.kinds ?? ["workflow"],
      Arr.some((each) => each === kind),
    );

/**
 * Turns a rule's report into a finding on the file, stamped with the rule id and its configured
 * severity.
 */
const diagnosticOf =
  (input: FileInput, active: ActiveRule) =>
  ({ rule, ...report }: Report): Diagnostic => ({
    path: input.path,
    ...report,
    rule: rule ?? active.id,
    severity: active.severity,
  });

/**
 * Runs a rule's check whether it returns an Effect or nothing, so synchronous and effectful rules
 * are handled alike.
 */
const checked = (active: ActiveRule, context: RuleContext): Effect.Effect<void> =>
  Effect.suspend(() => {
    const result = active.rule.check(context);
    if (Effect.isEffect(result)) {
      return result;
    }
    return Effect.void;
  });

/**
 * Runs one rule on a file inside its own span, collects what it reports, and fails with the rule
 * and path when the rule throws.
 */
const runRule =
  (input: FileInput) =>
  (active: ActiveRule): Effect.Effect<readonly Diagnostic[], Fu4Error> => {
    const reports: Report[] = [];
    const context: RuleContext = {
      filename: input.path,
      kind: input.kind,
      source: input.source,
      options: active.options,
      settings: input.settings,
      project: input.project,
      parseScript: input.parseScript,
      report: (report) => {
        reports.push(report);
      },
    };
    return checked(active, context).pipe(
      Effect.catchCause((cause) =>
        cause.pipe(failedWith(`fu4 rule ${active.id} failed on ${input.path}`), Effect.fail),
      ),
      Effect.map(() => pipe(reports, Arr.map(diagnosticOf(input, active)))),
      Effect.withSpan("fu4.rule", {
        attributes: { "fu4.rule.id": active.id, "code.file.path": input.path },
      }),
    );
  };

/**
 * Runs every rule that applies to a file's kind concurrently and returns all of their findings
 * together.
 */
export const runFile = Effect.fn("fu4.runFile")(function* runFile(input: FileInput) {
  const active = pipe(input.rules, Arr.filter(appliesTo(input.kind)));
  const results = yield* Effect.forEach(active, runRule(input), CONCURRENT);
  return Arr.flatten(results);
});
