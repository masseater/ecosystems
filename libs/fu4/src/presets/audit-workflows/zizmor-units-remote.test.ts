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

import { bestTag } from "./github-refs.ts";

/** @hime5 fu4.test.zizmor-units-remote.tag */
const Tag = Schema.Tuple([Schema.String, Schema.String]);

/** @hime5 fu4.test.zizmor-units-remote.tag-case */
const TagCase = Schema.Struct({
  id: Schema.String,
  tags: Schema.Array(Tag),
  subpath: Schema.NullOr(Schema.String),
  commit: Schema.String,
  result: Schema.NullOr(Schema.String),
});

/** @hime5 fu4.test.zizmor-units-remote.recorded */
const Recorded = Schema.fromJsonString(Schema.Struct({ bestTag: Schema.Array(TagCase) }));

type Units = typeof Recorded.Type;

/** @hime5 fu4.test.zizmor-units-remote.outcome */
interface Outcome {
  readonly id: string;
  readonly want: unknown;
  readonly have: unknown;
}

/** @hime5 fu4.test.zizmor-units-remote.fixture */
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

const tagOf = ([name, commit]: readonly [string, string]): { name: string; commit: string } => ({
  name,
  commit,
});

const tag = (found: Case<"bestTag">): Outcome => ({
  id: found.id,
  want: found.result,
  have: pipe(
    found.tags,
    Arr.map(tagOf),
    bestTag(Option.fromNullishOr(found.subpath))(found.commit),
    Option.map((best) => best.name),
    Option.getOrNull,
  ),
});

const outcomesOf = (units: Units): readonly Outcome[] => [...pipe(units.bestTag, Arr.map(tag))];

/** @hime5 fu4.test.zizmor-units-remote.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.zizmor-units-remote.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("matches zizmor's unit tests for tags", () =>
  Effect.gen(function* matchesZizmorRemote() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const units = yield* Schema.decodeEffect(Recorded)(text);
    const verdict = verdictOf([])(outcomesOf(units));

    expect(verdict).toStrictEqual({ unexpected: [], fixed: [] });
  }).pipe(services.runPromise));
