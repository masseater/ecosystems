import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Schema,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import type { AuditInput } from "#/presets/audit-workflows/input-model.ts";
import type { MatrixView } from "#/presets/audit-workflows/step.ts";

import { fencedInRoute } from "./expressions.ts";
import { expandsToStaticValues } from "./matrix.ts";
import { matrixOf, normalJobsOf } from "./workflow.ts";
import {
  NOT_BUILT,
  SEQUENTIAL,
  inputFor,
  workflowOf,
  INPUT_KIND,
} from "./zizmor-units-inputs.test.support.ts";
import type { Checked } from "./zizmor-units-inputs.test.support.ts";
import { FIXTURE, Recorded, contextOf, verdictOf } from "./zizmor-units.test.support.ts";
import type { Outcome, Units } from "./zizmor-units.test.support.ts";

/** One recorded zizmor unit test case of the given kind. */
type Case<Kind extends keyof Units> = Units[Kind][number];

/**
 * Maps zizmor's input kinds to the file names fu4 gives the recorded source.
 * @hime5 fu4.test.zizmor-units-matrix.input-kinds
 */
const KINDS = { Action: "action", Workflow: "workflow" } as const;

/** Lists the fenced expressions fu4 finds in an input, in the shape zizmor recorded. */
const fencedOf = (input: AuditInput): unknown =>
  pipe(
    fencedInRoute(input.document)([]),
    Arr.map(({ expr, start, end }) => ({ raw: expr.raw, start, end })),
  );

/** Reports whether a matrix context expands only to static values, as zizmor recorded it. */
const staticOf =
  (matrix: MatrixView) =>
  ({ context }: { readonly context: string }): unknown => ({
    context,
    result: pipe(contextOf(context), Option.map(expandsToStaticValues(matrix)), Option.getOrNull),
  });

/** Renders fu4's matrix view in the shape zizmor recorded for comparison. */
const viewJson =
  (found: Case<"matrix">) =>
  (matrix: MatrixView): unknown => ({
    expansions: pipe(
      matrix.expansions,
      Arr.map(({ path, value, location }) => ({ path, value, route: location.route })),
    ),
    indirectlyExpanded: Option.isSome(matrix.indirectlyExpanded),
    indirectInclusions: Option.isSome(matrix.indirectInclusions),
    indirectExclusions: Option.isSome(matrix.indirectExclusions),
    static: pipe(found.static, Arr.map(staticOf(matrix))),
  });

/** Builds the matrix of the recorded job from an input, or reports it was not built. */
const matrixJson =
  (found: Case<"matrix">) =>
  (input: AuditInput): unknown =>
    pipe(
      workflowOf(input),
      Option.flatMap((workflow) =>
        pipe(
          normalJobsOf(workflow),
          Arr.findFirst((job) => job.id === found.job),
        ),
      ),
      Option.flatMap(matrixOf),
      Option.match({ onNone: () => NOT_BUILT, onSome: viewJson(found) }),
    );

/** Compares fu4's fenced expressions in a recorded input with zizmor's expected result. */
const fencedOutcome =
  (root: string) =>
  (found: Case<"fencedInInput">): Checked =>
    Effect.map(
      inputFor({
        root,
        path: `${found.id}/${KINDS[found.input]}.yml`,
        kind: KINDS[found.input],
        text: found.source,
      }),
      (input): Outcome => ({
        id: found.id,
        want: found.result,
        have: Option.match(input, { onNone: () => NOT_BUILT, onSome: fencedOf }),
      }),
    );

/** Compares fu4's matrix expansion of a recorded workflow with zizmor's expected result. */
const matrixOutcome =
  (root: string) =>
  (found: Case<"matrix">): Checked =>
    Effect.map(
      inputFor({
        root,
        path: `.github/workflows/${found.id}.yml`,
        kind: INPUT_KIND.workflow,
        text: found.source,
      }),
      (input): Outcome => ({
        id: found.id,
        want: {
          expansions: found.expansions,
          indirectlyExpanded: found.indirectlyExpanded,
          indirectInclusions: found.indirectInclusions,
          indirectExclusions: found.indirectExclusions,
          static: found.static,
        },
        have: Option.match(input, { onNone: () => NOT_BUILT, onSome: matrixJson(found) }),
      }),
    );

/**
 * Directory of the test file, where the recorded zizmor unit fixture lives.
 * @hime5 fu4.test.zizmor-units-matrix.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Node runtime the matrix and fenced expression comparisons run on.
 * @hime5 fu4.test.zizmor-units-matrix.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for fenced expressions in inputs and matrices", () =>
  Effect.gen(function* matchesZizmorMatrix() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const fenced = yield* pipe(units.fencedInInput, Effect.forEach(fencedOutcome(dir), SEQUENTIAL));
    const matrices = yield* pipe(units.matrix, Effect.forEach(matrixOutcome(dir), SEQUENTIAL));
    const verdict = verdictOf([])([...fenced, ...matrices]);

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));
