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

import { parseExpression } from "#/presets/expression-tree/index.ts";
import type { ContextExpr, Expr } from "#/presets/expression-tree/index.ts";

import { asBare, envIsStatic, extractAllFenced, extractFenced } from "./expressions.ts";
import type { FencedAt } from "./expressions.ts";
import { normalizeShell } from "./shell.ts";
import {
  commentVersionOf,
  isAtLeast,
  isBefore,
  parseVersion,
  ratchetVersionOf,
} from "./version.ts";
import type { Version } from "./version.ts";

const isContext = (expr: Expr): expr is ContextExpr => expr.type === "context";

const contextOf = (text: string): Option.Option<ContextExpr> =>
  pipe(
    Result.getSuccess(parseExpression(text)),
    Option.map((spanned) => spanned.expr),
    Option.filter(isContext),
  );

/** @hime5 fu4.test.zizmor-units-text.id */
const id = Schema.String;

/** @hime5 fu4.test.zizmor-units-text.fenced */
const Fenced = Schema.Struct({ raw: Schema.String, start: Schema.Int, end: Schema.Int });

/** @hime5 fu4.test.zizmor-units-text.fences */
const Fences = Schema.Array(Fenced);

/** @hime5 fu4.test.zizmor-units-text.parsed-version */
const ParsedVersion = Schema.Struct({ major: Schema.Int, minor: Schema.Int, patch: Schema.Int });

/** @hime5 fu4.test.zizmor-units-text.capture */
const Capture = Schema.Struct({
  id,
  comment: Schema.String,
  capture: Schema.NullOr(Schema.String),
});

/** @hime5 fu4.test.zizmor-units-text.fenced-case */
const FencedCase = Schema.Struct({
  id,
  text: Schema.String,
  offset: Schema.Int,
  bare: Schema.String,
  raw: Schema.String,
  start: Schema.Int,
  end: Schema.Int,
});

/** @hime5 fu4.test.zizmor-units-text.all-fenced-case */
const AllFencedCase = Schema.Struct({ id, text: Schema.String, result: Fences });

/** @hime5 fu4.test.zizmor-units-text.shell-case */
const ShellCase = Schema.Struct({ id, input: Schema.String, output: Schema.String });

/** @hime5 fu4.test.zizmor-units-text.env-case */
const EnvCase = Schema.Struct({ id, context: Schema.String, result: Schema.Boolean });

/** @hime5 fu4.test.zizmor-units-text.parse-case */
const ParseCase = Schema.Struct({ id, input: Schema.String, result: Schema.NullOr(ParsedVersion) });

/** @hime5 fu4.test.zizmor-units-text.compare-case */
const CompareCase = Schema.Struct({
  id,
  lhs: Schema.String,
  rhs: Schema.String,
  ordering: Schema.Literals(["Less", "Equal", "Greater"]),
});

/** @hime5 fu4.test.zizmor-units-text.recorded */
const Recorded = Schema.fromJsonString(
  Schema.Struct({
    extractFenced: Schema.Array(FencedCase),
    extractAllFenced: Schema.Array(AllFencedCase),
    normalizeShell: Schema.Array(ShellCase),
    envIsStatic: Schema.Array(EnvCase),
    versionComment: Schema.Array(Capture),
    ratchetComment: Schema.Array(Capture),
    versionParse: Schema.Array(ParseCase),
    versionCompare: Schema.Array(CompareCase),
  }),
);

type Units = typeof Recorded.Type;

/** @hime5 fu4.test.zizmor-units-text.outcome */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.zizmor-units-text.fixture */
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

type Case<Kind extends keyof Units> = Units[Kind][number];

const fencedJson = ({ expr, start, end }: FencedAt): unknown => ({ raw: expr.raw, start, end });

const versionJson = (version: Version): unknown => ({
  major: version.major,
  minor: version.minor,
  patch: version.patch,
});

const orderingOf = (lhs: Version, rhs: Version): string => {
  if (isBefore(rhs)(lhs)) {
    return "Less";
  }
  if (isAtLeast(lhs)(rhs)) {
    return "Equal";
  }
  return "Greater";
};

const fenced = (found: Case<"extractFenced">): Outcome => ({
  id: found.id,
  want: { bare: found.bare, raw: found.raw, start: found.start, end: found.end },
  have: pipe(
    extractFenced(found.text)(found.offset),
    Option.map(({ expr, start, end }) => ({ bare: asBare(expr), raw: expr.raw, start, end })),
    Option.getOrNull,
  ),
});

const allFenced = (found: Case<"extractAllFenced">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(extractAllFenced(found.text), Arr.map(fencedJson)),
});

const shell = (found: Case<"normalizeShell">): Outcome => ({
  id: found.id,
  want: found.output,
  have: normalizeShell(found.input),
});

const staticEnv = (found: Case<"envIsStatic">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(
    contextOf(found.context),
    Option.map((context) => envIsStatic(context)([])),
    Option.getOrNull,
  ),
});

const captured =
  (capture: (raw: string) => Option.Option<string>) =>
  (found: Case<"versionComment">): Outcome => ({
    id: found.id,
    want: found.capture,
    have: Option.getOrNull(capture(found.comment)),
  });

const parsed = (found: Case<"versionParse">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(parseVersion(found.input), Option.map(versionJson), Option.getOrNull),
});

const compared = (found: Case<"versionCompare">): Outcome => ({
  id: found.id,
  want: found.ordering,
  have: pipe(
    Option.all([parseVersion(found.lhs), parseVersion(found.rhs)]),
    Option.map(([lhs, rhs]) => orderingOf(lhs, rhs)),
    Option.getOrNull,
  ),
});

const outcomesOf = (units: Units): readonly Outcome[] => [
  ...pipe(units.extractFenced, Arr.map(fenced)),
  ...pipe(units.extractAllFenced, Arr.map(allFenced)),
  ...pipe(units.normalizeShell, Arr.map(shell)),
  ...pipe(units.envIsStatic, Arr.map(staticEnv)),
  ...pipe(units.versionComment, Arr.map(captured(commentVersionOf))),
  ...pipe(units.ratchetComment, Arr.map(captured(ratchetVersionOf))),
  ...pipe(units.versionParse, Arr.map(parsed)),
  ...pipe(units.versionCompare, Arr.map(compared)),
];

/** @hime5 fu4.test.zizmor-units-text.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.zizmor-units-text.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for fenced expressions, shells and versions", () =>
  Effect.gen(function* matchesZizmorText() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(outcomesOf(units));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));
