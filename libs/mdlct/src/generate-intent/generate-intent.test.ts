import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Order, Path } from "effect";
import { expect } from "vite-plus/test";

import { generateIntent } from "./generate-intent.ts";

/** @hime5 mdlct.test.generate-intent.fixture Directory holding the input skills and the expected Intent output. */
const FIXTURE = new URL("../../fixtures/intent", import.meta.url).pathname;

/** @hime5 mdlct.test.generate-intent.msch Directory of the msch package, used as a real package with published skills. */
const MSCH = new URL("../../../msch", import.meta.url).pathname;

/** @hime5 mdlct.test.generate-intent.skills Skill files the fixture is expected to produce, in sorted order. */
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

const requiresOfReal = Effect.fn("requiresOfReal")(function* requiresOfReal() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* fs.copyFile(path.join(MSCH, "package.json"), path.join(root, "package.json"));
  yield* fs.copy(path.join(MSCH, "skills"), path.join(root, "skills"));
  yield* generateIntent(root);
  const text = yield* fs.readFileString(
    path.join(root, "skills", "msch-workspace-settings", "SKILL.md"),
  );

  expect(text).toContain("requires:\n  - msch-repository-config\n");
}, Effect.scoped);

layer(nodeServices)("generateIntent", (it) => {
  it.effect("writes the Intent frontmatter that the body and package.json imply", () =>
    writesExpected(),
  );

  it.effect("writes requires for a published skill that lists a skill of its package", () =>
    requiresOfReal(),
  );
});
