import { isDeepStrictEqual } from "node:util";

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

import { defineRule, lintText } from "#/index.ts";
import type { Fu4Config, Fu4Error, InputKind, RuleContext } from "#/index.ts";

import { configurable, fixed, usageOf } from "./coordinate.ts";
import { inputOf } from "./input.ts";
import { stepView, stepsOf } from "./workflow-steps.ts";
import { normalJobsOf } from "./workflow.ts";

type ControlExpr = Parameters<ReturnType<typeof configurable>>[number];
type Coordinate = ReturnType<typeof fixed>;
type AuditInput = Option.Option.Value<ReturnType<ReturnType<ReturnType<typeof inputOf>>>>;
type WorkflowInput = Extract<AuditInput, { readonly kind: "workflow" }>;

/** @hime5 fu4.test.zizmor-units-usage.version-schema */
const VersionSchema = Schema.Struct({
  raw: Schema.String,
  major: Schema.Int,
  minor: Schema.Int,
  patch: Schema.Int,
});

/** @hime5 fu4.test.zizmor-units-usage.field-type-schema */
const FieldTypeSchema = Schema.Union([
  Schema.Struct({ type: Schema.Literals(["boolean", "free-string"]) }),
  Schema.Struct({ type: Schema.Literal("exact"), items: Schema.Array(Schema.String) }),
]);

/** @hime5 fu4.test.zizmor-units-usage.lazy-control */
type LazyControl = () => Schema.Codec<ControlExpr>;

const allMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("all"), exprs: Schema.Array(Schema.suspend(lazy)) });

const anyMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("any"), exprs: Schema.Array(Schema.suspend(lazy)) });

const notMember = (lazy: LazyControl): Schema.Codec<ControlExpr> =>
  Schema.Struct({ type: Schema.Literal("not"), expr: Schema.suspend(lazy) });

const ControlSchema: Schema.Codec<ControlExpr> = Schema.Union([
  Schema.Struct({ type: Schema.Literal("version-less-than"), version: VersionSchema }),
  Schema.Struct({
    type: Schema.Literal("field"),
    toggle: Schema.Literals(["opt-in", "opt-out"]),
    field: Schema.String,
    fieldType: FieldTypeSchema,
    satisfiedByDefault: Schema.Boolean,
  }),
  allMember(() => ControlSchema),
  anyMember(() => ControlSchema),
  notMember(() => ControlSchema),
]);

/** @hime5 fu4.test.zizmor-units-usage.fixed-schema */
const FixedSchema = Schema.Struct({ type: Schema.Literal("fixed"), pattern: Schema.String });

/** @hime5 fu4.test.zizmor-units-usage.configurable-schema */
const ConfigurableSchema = Schema.Struct({
  type: Schema.Literal("configurable"),
  pattern: Schema.String,
  control: ControlSchema,
});

/** @hime5 fu4.test.zizmor-units-usage.usage-case */
const UsageCase = Schema.Struct({
  id: Schema.String,
  source: Schema.String,
  step: Schema.Int,
  coordinate: Schema.Union([FixedSchema, ConfigurableSchema]),
  result: Schema.NullOr(Schema.Unknown),
});

/** @hime5 fu4.test.zizmor-units-usage.recorded */
const Recorded = Schema.fromJsonString(Schema.Struct({ coordinateUsage: Schema.Array(UsageCase) }));

type Units = typeof Recorded.Type;

/** @hime5 fu4.test.zizmor-units-usage.outcome */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.zizmor-units-usage.fixture */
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

/** @hime5 fu4.test.zizmor-units-usage.checked */
type Checked = Effect.Effect<Outcome, Fu4Error>;

/** @hime5 fu4.test.zizmor-units-usage.captured */
const captured = new Map<string, AuditInput>();

/** @hime5 fu4.test.zizmor-units-usage.capture */
const capture = defineRule({
  meta: { description: "Keeps the audit input fu4 builds", kinds: ["workflow", "action"] },
  check: (context: RuleContext) =>
    Effect.sync(() => {
      for (const input of Option.toArray(inputOf(context.kind)(context.filename)(context.source))) {
        captured.set(context.filename, input);
      }
    }),
});

/** @hime5 fu4.test.zizmor-units-usage.config */
const CONFIG: Fu4Config = {
  plugins: { capture: { rules: { capture } } },
  rules: { "capture/capture": "error" },
};

/** @hime5 fu4.test.zizmor-units-usage.lintable */
interface Lintable {
  readonly root: string;
  readonly path: string;
  readonly kind: InputKind;
  readonly text: string;
}

/** @hime5 fu4.test.zizmor-units-usage.not-built */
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

/** @hime5 fu4.test.zizmor-units-usage.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

type Case<Kind extends keyof Units> = Units[Kind][number];

const coordinateOf = (found: Case<"coordinateUsage">): Coordinate => {
  if (found.coordinate.type === "fixed") {
    return fixed(found.coordinate.pattern);
  }
  return configurable(found.coordinate.pattern)(found.coordinate.control);
};

const usageJson =
  (found: Case<"coordinateUsage">) =>
  (input: AuditInput): unknown =>
    pipe(
      workflowOf(input),
      Option.flatMap((workflow) => Arr.head(normalJobsOf(workflow))),
      Option.flatMap((job) => Arr.get(stepsOf(job), found.step)),
      Option.map((step) => Option.getOrNull(usageOf(coordinateOf(found))(stepView(step)))),
      Option.getOrElse((): unknown => NOT_BUILT),
    );

const usageOutcome =
  (root: string) =>
  (found: Case<"coordinateUsage">): Checked =>
    Effect.map(
      inputFor({
        root,
        path: `.github/workflows/${found.id}.yml`,
        kind: "workflow",
        text: found.source,
      }),
      (input): Outcome => ({
        id: found.id,
        want: found.result,
        have: Option.match(input, { onNone: () => NOT_BUILT, onSome: usageJson(found) }),
      }),
    );

/** @hime5 fu4.test.zizmor-units-usage.test-directory */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.zizmor-units-usage.node-runtime */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for action coordinate usage", () =>
  Effect.gen(function* matchesZizmorUsage() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const outcomes = yield* pipe(
      units.coordinateUsage,
      Effect.forEach(usageOutcome(dir), SEQUENTIAL),
    );

    expect(verdictOf([])(outcomes)).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));
