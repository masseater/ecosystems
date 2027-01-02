import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Record as Rec, Schema, Tracer, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/repository-files.ts";
import { directoryWith, fixtureLayer } from "#/repository-fixtures.ts";

import { openWorkspace, withProject } from "./project.ts";

const stringifyUnknown = Schema.encodeEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 repo-kit.test.project.marker */
const MARKER = "@marker";

/** @hime5 repo-kit.test.project.load-attributes */
const LOAD_ATTRIBUTES = [
  "msch.compiler.memory.rss",
  "msch.compiler.requests",
  "msch.compiler.round_trip_ms",
  "msch.compiler.server_ms",
  "msch.project.config",
  "msch.project.program_files",
  "msch.project.source_files",
  "process.memory.heap_used",
  "process.memory.rss",
] as const;

const fixtureConfig = Effect.fn(function* fixtureConfig() {
  const files = yield* RepositoryFiles;
  const root = yield* directoryWith({
    "package.json": yield* stringifyUnknown({ name: "fixture" }),
    "tsconfig.json": yield* stringifyUnknown({
      compilerOptions: { module: "nodenext", noEmit: true },
      include: ["src"],
    }),
    "src/main.ts": "export const answer = 42;\n",
  });
  return { root, config: files.join(root, "tsconfig.json") };
});

/** @hime5 repo-kit.test.project.measures-on-its-own-span */
const measuresOnItsOwnSpan = Effect.gen(function* measuresOnItsOwnSpan() {
  const spans: Tracer.Span[] = [];
  const recording = Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);
      spans.push(span);
      return span;
    },
  });
  const { root, config } = yield* fixtureConfig();
  const workspace = yield* openWorkspace(root, MARKER);
  yield* withProject(workspace)(config)(() => Effect.void).pipe(Effect.withTracer(recording));
  const load = yield* pipe(
    spans,
    Arr.findFirst((span) => span.name === "loadProject"),
    Effect.fromOption,
  );
  const names = pipe(Rec.fromEntries(load.attributes), Rec.keys);

  expect(names).toStrictEqual(expect.arrayContaining([...LOAD_ATTRIBUTES]));
}).pipe(Effect.scoped);

layer(fixtureLayer)("withProject", (it) => {
  it.effect(
    "records what loading a project cost on the span of the load",
    () => measuresOnItsOwnSpan,
  );
});
