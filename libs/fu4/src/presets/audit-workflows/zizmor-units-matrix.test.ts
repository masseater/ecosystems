import { isDeepStrictEqual } from "node:util";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Path,
  Result,
  Schema,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { defineRule, lintText } from "#/index.ts";
import type { Fu4Config, Fu4Error, InputKind, RuleContext } from "#/index.ts";
import { parseExpression } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Expr } from "#/presets/expression-tree/index.ts";

import { fencedInRoute } from "./expressions.ts";
import { inputOf } from "./input.ts";
import { expandsToStaticValues } from "./matrix.ts";
import { matrixOf, normalJobsOf } from "./workflow.ts";

type AuditInput = Option.Option.Value<ReturnType<ReturnType<ReturnType<typeof inputOf>>>>;
type WorkflowInput = Extract<AuditInput, { readonly kind: "workflow" }>;
type MatrixView = Option.Option.Value<ReturnType<typeof matrixOf>>;

const isContext = (expr: Expr): expr is ContextExpr => expr.type === "context";

const contextOf = (text: string): Option.Option<ContextExpr> =>
  pipe(
    Result.getSuccess(parseExpression(text)),
    Option.map((spanned) => spanned.expr),
    Option.filter(isContext),
  );

/** @hime5 fu4.test.zizmor-units-matrix.id */
const id = Schema.String;

/** @hime5 fu4.test.zizmor-units-matrix.fenced */
const Fenced = Schema.Struct({ raw: Schema.String, start: Schema.Int, end: Schema.Int });

/** @hime5 fu4.test.zizmor-units-matrix.fences */
const Fences = Schema.Array(Fenced);

/** @hime5 fu4.test.zizmor-units-matrix.route */
const Route = Schema.Array(Schema.Union([Schema.String, Schema.Int]));

/** @hime5 fu4.test.zizmor-units-matrix.expansion-schema */
const ExpansionSchema = Schema.Struct({ path: Schema.String, value: Schema.String, route: Route });

/** @hime5 fu4.test.zizmor-units-matrix.static-schema */
const StaticSchema = Schema.Struct({ context: Schema.String, result: Schema.Boolean });

/** @hime5 fu4.test.zizmor-units-matrix.input-fenced-case */
const InputFencedCase = Schema.Struct({
  id,
  input: Schema.Literals(["Action", "Workflow"]),
  source: Schema.String,
  result: Fences,
});

/** @hime5 fu4.test.zizmor-units-matrix.matrix-case */
const MatrixCase = Schema.Struct({
  id,
  source: Schema.String,
  job: Schema.String,
  expansions: Schema.Array(ExpansionSchema),
  indirectlyExpanded: Schema.Boolean,
  indirectInclusions: Schema.Boolean,
  indirectExclusions: Schema.Boolean,
  static: Schema.Array(StaticSchema),
});

/** @hime5 fu4.test.zizmor-units-matrix.recorded */
const Recorded = Schema.fromJsonString(
  Schema.Struct({
    fencedInInput: Schema.Array(InputFencedCase),
    matrix: Schema.Array(MatrixCase),
  }),
);

type Units = typeof Recorded.Type;

/** @hime5 fu4.test.zizmor-units-matrix.outcome */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.zizmor-units-matrix.fixture */
const FIXTURE = "fixtures/zizmor-units/units.json";

const differs = (outcome: Outcome): boolean => !isDeepStrictEqual(outcome.want, outcome.have);

const verdictOf =
  (known: readonly string[]) =>
  (outcomes: readonly Outcome[]): { unexpected: readonly Outcome[]; fixed: readonly string[] } => {
    const failing = pipe(outcomes, Arr.filter(differs));
    const failed = (outcomeId: string): boolean =>
      pipe(
        failing,
        Arr.some((outcome) => outcome.id === outcomeId),
      );
    const ids = new Set(
      pipe(
        outcomes,
        Arr.map((outcome) => outcome.id),
      ),
    );
    return {
      unexpected: pipe(
        failing,
        Arr.filter((outcome) => !Arr.contains(known, outcome.id)),
      ),
      fixed: pipe(
        known,
        Arr.filter((knownId) => ids.has(knownId) && !failed(knownId)),
      ),
    };
  };

/** @hime5 fu4.test.zizmor-units-matrix.checked */
type Checked = Effect.Effect<Outcome, Fu4Error>;

/** @hime5 fu4.test.zizmor-units-matrix.captured */
const captured = new Map<string, AuditInput>();

/** @hime5 fu4.test.zizmor-units-matrix.capture */
const capture = defineRule({
  meta: { description: "Keeps the audit input fu4 builds", kinds: ["workflow", "action"] },
  check: (context: RuleContext) =>
    Effect.sync(() => {
      for (const input of Option.toArray(inputOf(context.kind)(context.filename)(context.source))) {
        captured.set(context.filename, input);
      }
    }),
});

/** @hime5 fu4.test.zizmor-units-matrix.config */
const CONFIG: Fu4Config = {
  plugins: { capture: { rules: { capture } } },
  rules: { "capture/capture": "error" },
};

/** @hime5 fu4.test.zizmor-units-matrix.lintable */
interface Lintable {
  readonly root: string;
  readonly path: string;
  readonly kind: InputKind;
  readonly text: string;
}

/** @hime5 fu4.test.zizmor-units-matrix.not-built */
const NOT_BUILT = "fu4 built no input";

const inputFor = Effect.fn("inputFor")(function* inputFor(lintable: Lintable) {
  yield* lintText({ ...lintable, config: CONFIG });
  return Option.fromNullishOr(captured.get(lintable.path));
});

const workflowOf = (input: AuditInput): Option.Option<WorkflowInput> => {
  if (input.kind === "workflow") {
    return Option.some(input);
  }
  return Option.none();
};

/** @hime5 fu4.test.zizmor-units-matrix.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

type Case<Kind extends keyof Units> = Units[Kind][number];

const fencedOf = (input: AuditInput): unknown =>
  pipe(
    fencedInRoute(input.document)([]),
    Arr.map(({ expr, start, end }) => ({ raw: expr.raw, start, end })),
  );

const staticOf =
  (matrix: MatrixView) =>
  ({ context }: { readonly context: string }): unknown => ({
    context,
    result: pipe(contextOf(context), Option.map(expandsToStaticValues(matrix)), Option.getOrNull),
  });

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

const inputKindOf = (input: Case<"fencedInInput">["input"]): InputKind => {
  if (input === "Action") {
    return "action";
  }
  return "workflow";
};

const fencedOutcome =
  (root: string) =>
  (found: Case<"fencedInInput">): Checked => {
    const kind = inputKindOf(found.input);
    return Effect.map(
      inputFor({
        root,
        path: `${found.id}/${kind}.yml`,
        kind,
        text: found.source,
      }),
      (input): Outcome => ({
        id: found.id,
        want: found.result,
        have: Option.match(input, { onNone: () => NOT_BUILT, onSome: fencedOf }),
      }),
    );
  };

const matrixOutcome =
  (root: string) =>
  (found: Case<"matrix">): Checked =>
    Effect.map(
      inputFor({
        root,
        path: `.github/workflows/${found.id}.yml`,
        kind: "workflow",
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

/** @hime5 fu4.test.zizmor-units-matrix.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.zizmor-units-matrix.services */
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
