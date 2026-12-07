import { Array as Arr, Option, Result, Schema, pipe } from "effect";

import type { EnvValue, RepositoryUses } from "#/presets/audit-workflows/common-model.ts";
import type { SymbolicLocation } from "#/presets/audit-workflows/finding-model.ts";
import { annotated, keyOnly, withKeys } from "#/presets/audit-workflows/location.ts";
import { isRepositoryBody } from "#/presets/audit-workflows/step.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { parsePattern, patternMatches, usesRef } from "#/presets/audit-workflows/uses.ts";
import type { UsesPattern } from "#/presets/audit-workflows/uses.ts";
import codeqlSinks from "#/presets/upstream/zizmor/codeql-injection-sinks.json" with { type: "json" };

/**
 * Actions outside the CodeQL list whose named inputs run arbitrary code.
 * @hime5 fu4.template-injection-sinks.extra-sinks
 */
const EXTRA_SINKS: readonly (readonly [string, readonly string[]])[] = [
  ["amadevus/pwsh-script", ["script"]],
  ["jannekem/run-python-script-action", ["script"]],
  ["cardinalby/js-eval-action", ["expression"]],
  ["addnab/docker-run-action", ["options", "run"]],
];

/** Schema of the CodeQL sink table: action patterns with the inputs that run code. */
const SinkTable = Schema.Array(Schema.Tuple([Schema.String, Schema.Array(Schema.String)]));

/**
 * Actions and code-running inputs taken from the vendored CodeQL injection sink list.
 * @hime5 fu4.template-injection-sinks.codeql-sinks
 */
const CODEQL_SINKS = Result.getOrThrow(Schema.decodeUnknownResult(SinkTable)(codeqlSinks));

/** Parses the action pattern of a sink entry. */
const sinkOf = ([pattern, inputs]: readonly [string, readonly string[]]): readonly [
  UsesPattern,
  readonly string[],
] => [Result.getOrThrow(parsePattern(pattern)), inputs];

/**
 * Every known action whose inputs execute code, with its patterns parsed for matching.
 * @hime5 fu4.template-injection-sinks.sinks
 */
const SINKS: readonly (readonly [UsesPattern, readonly string[]])[] = pipe(
  [...CODEQL_SINKS, ...EXTRA_SINKS],
  Arr.map(sinkOf),
);

/** Text that a step runs as code, with where it sits and the locations that explain why. */
export interface Script {
  readonly text: string;
  readonly location: SymbolicLocation;
  readonly related: readonly SymbolicLocation[];
}

/** Lists the inputs of a used action that execute code. */
const sinksOf = (uses: RepositoryUses): readonly string[] =>
  pipe(
    Arr.findFirst(SINKS, ([pattern]) => patternMatches(pattern)(usesRef(uses))),
    Option.match({ onNone: () => [], onSome: ([, inputs]) => inputs }),
  );

/** Reads a step input when it is a literal string. */
const stringInput =
  (inputs: ReadonlyMap<string, EnvValue>) =>
  (input: string): Option.Option<string> =>
    pipe(
      Option.fromNullishOr(inputs.get(input)),
      Option.flatMap((value) => {
        if (value.type === "string") {
          return Option.some(value.value);
        }
        return Option.none();
      }),
    );

/**
 * Collects the code a step runs, from a run block or from code-running inputs of a known action,
 * for template injection checks.
 */
export const scriptsOf = (view: StepView): readonly Script[] => {
  const { body, location } = view;
  if (body.type === "run") {
    return [
      {
        text: body.run,
        location: withKeys("run")(location),
        related: [keyOnly(annotated("this run block")(withKeys("run")(location)))],
      },
    ];
  }
  if (!isRepositoryBody(body) || body.with.type !== "literal") {
    return [];
  }
  const inputs = body.with.value;
  return pipe(
    sinksOf(body.uses),
    Arr.flatMap((input) =>
      pipe(
        stringInput(inputs)(input),
        Option.map((text) => ({
          text,
          location: withKeys("with", input)(location),
          related: [
            annotated("action accepts arbitrary code")(withKeys("uses")(location)),
            keyOnly(annotated("via this input")(withKeys("with", input)(location))),
          ],
        })),
        Option.toArray,
      ),
    ),
  );
};
