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

/** @hime5 fu4.test.actionlint-globs.fixture */
const FIXTURE = "fixtures/actionlint/globs.json";

/** @hime5 fu4.test.actionlint-globs.ref-kind */
const REF = "ref";

/** @hime5 fu4.test.actionlint-globs.invalid-schema */
const InvalidSchema = Schema.Struct({ message: Schema.String, column: Schema.Int });

/** @hime5 fu4.test.actionlint-globs.glob-schema */
const GlobSchema = Schema.Struct({
  id: Schema.String,
  glob: Schema.Literals(["ref", "path"]),
  pattern: Schema.String,
  errors: Schema.Array(InvalidSchema),
});

type Glob = typeof GlobSchema.Type;

/** @hime5 fu4.test.actionlint-globs.recorded */
const Recorded = GlobSchema.pipe(Schema.Array, Schema.fromJsonString);

/** @hime5 fu4.test.actionlint-globs.outcome */
interface Outcome {
  readonly id: string;
  readonly want: readonly string[];
  readonly have: readonly string[];
}

const keysOf = (errors: readonly InvalidGlob[]): readonly string[] =>
  pipe(
    errors,
    Arr.map(({ message, column }) => `${String(column)}: ${message}`),
  );

const validated = (glob: Glob): readonly InvalidGlob[] => {
  if (glob.glob === REF) {
    return validateRef(glob.pattern);
  }
  return validatePath(glob.pattern);
};

const outcomeOf = (glob: Glob): Outcome => ({
  id: glob.id,
  want: keysOf(glob.errors),
  have: keysOf(validated(glob)),
});

const differs = (outcome: Outcome): boolean =>
  !Arr.makeEquivalence(Str.Equivalence)(outcome.want, outcome.have);

/** @hime5 fu4.test.actionlint-globs.here */
const here = Effect.gen(function* here() {
  const path = yield* Path.Path;
  const file = yield* path.fromFileUrl(new URL(import.meta.url));
  return path.dirname(file);
});

/** @hime5 fu4.test.actionlint-globs.services */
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
