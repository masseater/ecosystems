import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  Schema,
  String as Str,
  pipe,
} from "effect";
import { afterAll, expect, test } from "vite-plus/test";

import { validatePath, validateRef } from "./index.ts";
import type { InvalidGlob } from "./index.ts";

/**
 * Recorded glob patterns and expected errors taken from actionlint's tests.
 * @hime5 fu4.test.actionlint-globs.fixture
 */
const FIXTURE = "fixtures/actionlint/globs.json";

/**
 * Marks a recorded pattern as a branch or tag filter rather than a path filter.
 * @hime5 fu4.test.actionlint-globs.ref-kind
 */
const REF = "ref";

/** Shape of one error actionlint reported for a glob. */
const InvalidSchema = Schema.Struct({ message: Schema.String, column: Schema.Int });

/**
 * Shape of one recorded glob case: whether it filters refs or paths, the pattern and its expected
 * errors.
 */
const GlobSchema = Schema.Struct({
  id: Schema.String,
  glob: Schema.Literals(["ref", "path"]),
  pattern: Schema.String,
  errors: Schema.Array(InvalidSchema),
});

/** One recorded glob case decoded from the fixture. */
type Glob = typeof GlobSchema.Type;

/** Decodes the JSON fixture of recorded glob cases. */
const Recorded = GlobSchema.pipe(Schema.Array, Schema.fromJsonString);

/** Expected and actual errors of one glob case, keyed by its id. */
interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

/** Formats glob errors as column and message so expected and actual can be compared. */
const keysOf = (errors: readonly InvalidGlob[]): readonly string[] =>
  pipe(
    errors,
    Arr.map(({ message, column }) => `${String(column)}: ${message}`),
  );

/** Validates a recorded pattern with the ref or path validator its kind calls for. */
const validated = (glob: Glob): readonly InvalidGlob[] => {
  if (glob.glob === REF) {
    return validateRef(glob.pattern);
  }
  return validatePath(glob.pattern);
};

/** Pairs the expected errors of a glob case with the ones fu4 reports. */
const outcomeOf = (glob: Glob): Outcome => ({
  id: glob.id,
  want: keysOf(glob.errors),
  have: keysOf(validated(glob)),
});

/** Tells whether fu4 disagreed with actionlint on a glob case. */
const differs = (outcome: Outcome): boolean =>
  !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

/**
 * Directory of the test file, against which the glob fixture is resolved.
 * @hime5 fu4.test.actionlint-globs.here
 */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/**
 * Node runtime that the glob test runs its effects on and disposes afterward.
 * @hime5 fu4.test.actionlint-globs.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

test("validates every glob actionlint's tests validate as actionlint does", () =>
  Effect.gen(function* validatesEveryGlob() {
    const fileSystem = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const dir = yield* here;
    const text = yield* fileSystem.readFileString(path.join(dir, FIXTURE));
    const globs = yield* Schema.decodeEffect(Recorded)(text);
    const failing = pipe(globs, Arr.map(outcomeOf), Arr.filter(differs));

    expect(failing).toStrictEqual([]);
  }).pipe(services.runPromise));
