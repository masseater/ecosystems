import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Order, Path } from "effect";
import { expect } from "vite-plus/test";

import { generateIntent } from "./generate-intent.ts";

const FIXTURE = new URL("../../../../fixtures/intent", import.meta.url).pathname;

const SKILLS = [
  "skills/setup-pkg/SKILL.md",
  "skills/use-pkg/SKILL.md",
  "skills/use-pkg/nested/SKILL.md",
];

const matchesExpected = Effect.fn("matchesExpected")(function* matchesExpected(
  root: string,
  file: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const actual = yield* fs.readFileString(path.join(root, file));
  const expected = yield* fs.readFileString(path.join(FIXTURE, "expected", file));

  expect(actual).toBe(expected);
});

const writesExpected = Effect.fn("writesExpected")(function* writesExpected() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* fs.copy(path.join(FIXTURE, "input"), root);
  const written = yield* generateIntent(root);

  expect(Arr.sort(written, Order.String)).toStrictEqual(SKILLS);

  yield* Effect.forEach(SKILLS, (file) => matchesExpected(root, file), {
    concurrency: 1,
    discard: true,
  });
}, Effect.scoped);

layer(nodeServices)("generateIntent", (it) => {
  it.effect("writes the Intent frontmatter that the body and package.json imply", () =>
    writesExpected(),
  );
});
