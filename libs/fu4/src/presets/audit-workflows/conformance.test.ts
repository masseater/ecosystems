import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Order,
  Path,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";
import { parse } from "yaml";

import type { Fu4Config } from "#/config/index.ts";
import { lintText } from "#/lint-text.test.support.ts";

import { AUDITS } from "./concerns/index.ts";
import { ExpectedFinding, expectedOf, probe } from "./conformance.test.support.ts";
import type { Expected } from "./conformance.test.support.ts";
import { kindOf } from "./workflow-paths.test.support.ts";

/**
 * Runtime with the Node services that the corpus comparison reads fixtures through.
 * @hime5 fu4.test.conformance.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/**
 * Directory beside the test that holds the zizmor corpus recorded for comparison.
 * @hime5 fu4.test.conformance.fixtures
 */
const FIXTURES = "fixtures";

/**
 * Runs corpus cases one at a time.
 * @hime5 fu4.test.conformance.sequential
 */
const SEQUENTIAL = { concurrency: 1 } as const;

/**
 * Idents of zizmor audits that fu4 implements, so expected findings of other audits are left out of
 * the comparison.
 * @hime5 fu4.test.conformance.ported
 */
const PORTED = new Set(
  pipe(
    AUDITS,
    Arr.map((audit) => audit.ident),
  ),
);

/**
 * One recorded corpus case: the input workflow, its optional zizmor config and the findings zizmor
 * reported.
 */
const Case = Schema.Struct({
  input: Schema.String,
  config: Schema.NullOr(Schema.String),
  findings: Schema.Array(ExpectedFinding),
});

/** Encodes an expected finding as JSON text so findings can be compared as strings. */
const ExpectedJson = Schema.fromJsonString(ExpectedFinding);

/** Encodes a finding as its JSON text for comparison. */
const keyOf = (entry: Expected): string =>
  Result.getOrThrow(Schema.encodeResult(ExpectedJson)(entry));

/** Turns findings into sorted keys so their order does not affect the comparison. */
const sorted = (entries: readonly Expected[]): readonly string[] =>
  Arr.sort(pipe(entries, Arr.map(keyOf)), Order.String);

/** Shape of a zizmor config file, of which only its rules settings are used. */
const RulesFile = Schema.Struct({ rules: Schema.optional(Schema.Unknown) });

/** Reads the rules settings out of a case's zizmor config text when there is one. */
const rulesOf = (text: Option.Option<string>): Option.Option<unknown> =>
  pipe(
    text,
    Option.map(parse),
    Option.flatMap(Schema.decodeUnknownOption(RulesFile)),
    Option.flatMap((file) => Option.fromNullishOr(file.rules)),
  );

/**
 * Builds a fu4 config that runs the probe rule with zizmor's auditor persona offline and the case's
 * rules.
 */
const configOf = (rules: Option.Option<unknown>): Fu4Config => ({
  plugins: { probe: { rules: { probe } } },
  rules: { "probe/probe": "error" },
  settings: {
    zizmor: {
      ...Option.match(rules, { onNone: () => ({}), onSome: (value) => ({ rules: value }) }),
      persona: "auditor",
      online: false,
    },
  },
});

/**
 * Lints one corpus case and returns the findings zizmor recorded next to the ones fu4 reports, both
 * sorted.
 */
const compare = Effect.fn("compare")(function* compare(inputs: string, entry: typeof Case.Type) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fileSystem.readFileString(path.join(inputs, entry.input));
  const config = yield* Option.fromNullishOr(entry.config).pipe(
    Option.map((file) => fileSystem.readFileString(path.join(inputs, file))),
    Effect.transposeOption,
  );
  const found = yield* lintText({
    root: inputs,
    path: entry.input,
    kind: kindOf(entry.input),
    text,
    config: pipe(config, rulesOf, configOf),
  });
  const have = pipe(
    found,
    Arr.map((diagnostic) => expectedOf(diagnostic.message)),
  );
  const want = pipe(
    entry.findings,
    Arr.filter((each) => PORTED.has(each.ident)),
  );
  return { input: entry.input, want: sorted(want), have: sorted(have) };
});

/** Tells whether a case's recorded and reported findings disagree. */
const differs = (outcome: {
  readonly want: readonly string[];
  readonly have: readonly string[];
}): boolean => !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

test("matches zizmor on its recorded corpus", () =>
  Effect.gen(function* corpus() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const file = yield* path.fromFileUrl(new URL(import.meta.url));
    const base = path.join(path.dirname(file), FIXTURES);
    const raw = yield* fileSystem.readFileString(path.join(base, "expected.json"));
    const cases = yield* Schema.decodeEffect(Case.pipe(Schema.Array, Schema.fromJsonString))(raw);
    const inputs = path.join(base, "inputs");
    const outcomes = yield* Effect.forEach(cases, (entry) => compare(inputs, entry), SEQUENTIAL);

    expect(pipe(outcomes, Arr.filter(differs))).toStrictEqual([]);
  }).pipe(services.runPromise));
