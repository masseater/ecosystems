import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Order, Path, String as Str } from "effect";
import { expect } from "vite-plus/test";

import { generateIntent } from "./generate-intent.ts";

/** @hime5 mdlct.test.generate-intent.fixture */
const FIXTURE = new URL("../../fixtures/intent", import.meta.url).pathname;

/** @hime5 mdlct.test.generate-intent.plugins */
const PLUGINS = new URL("../../../agent-effect-plugins", import.meta.url).pathname;

/** @hime5 mdlct.test.generate-intent.skills */
const SKILLS = [
  "skills/extend-pkg/SKILL.md",
  "skills/setup-pkg/SKILL.md",
  "skills/use-pkg/SKILL.md",
  "skills/use-pkg/nested/SKILL.md",
];

/** @hime5 mdlct.test.generate-intent.skill */
const SKILL = "skills/demo/SKILL.md";

/** @hime5 mdlct.test.generate-intent.body */
const BODY = "\n# demo\n\nRead [the entry](../../src/index.ts).\n";

/** @hime5 mdlct.test.generate-intent.written */
const WRITTEN = `---
name: demo
description: Does a thing.
metadata:
  argument-hint: a page
  type: core
  library: demo
  library_version: 1.0.0
sources:
  - src/index.ts
---
${BODY}`;

const skillWith = (fence: string, fields: string): string => `${fence}\n${fields}${fence}\n${BODY}`;

/** @hime5 mdlct.test.generate-intent.fields */
const FIELDS = "name: demo\ndescription: Does a thing.\nargument-hint: a page\n";

const matchesExpected = Effect.fn(function* matchesExpected(root: string, file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const actual = yield* fs.readFileString(path.join(root, file));
  const expected = yield* fs.readFileString(path.join(FIXTURE, "expected", file));

  expect(actual).toBe(expected);
});

const writesExpected = Effect.fn(function* writesExpected() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* fs.copy(path.join(FIXTURE, "input"), root);
  yield* fs.makeDirectory(path.join(root, "src"), { recursive: true });
  yield* fs.writeFileString(path.join(root, "src", "index.ts"), "export const value = 1;\n");
  const written = yield* generateIntent(root);

  expect(Arr.sort(written, Order.String)).toStrictEqual(SKILLS);

  yield* Effect.forEach(SKILLS, (file) => matchesExpected(root, file), {
    concurrency: 1,
    discard: true,
  });
}, Effect.scoped);

const packageWith = Effect.fn(function* packageWith(skill: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  const file = path.join(root, SKILL);
  yield* fs.writeFileString(
    path.join(root, "package.json"),
    `{ "name": "demo", "version": "1.0.0" }`,
  );
  yield* fs.makeDirectory(path.dirname(file), { recursive: true });
  yield* fs.writeFileString(file, skill);
  return { root, read: fs.readFileString(file) };
});

const writesTheSameTwice = Effect.fn(function* writesTheSameTwice(skill: string) {
  const { root, read } = yield* packageWith(skill);
  yield* generateIntent(root);
  const once = yield* read;
  yield* generateIntent(root);
  const twice = yield* read;

  expect({ once, twice }).toStrictEqual({ once: WRITTEN, twice: WRITTEN });
}, Effect.scoped);

const refuses = Effect.fn(function* refuses(skill: string) {
  const { root, read } = yield* packageWith(skill);
  const failure = yield* Effect.flip(generateIntent(root));
  const left = yield* read;

  expect({ names: Str.startsWith(`${SKILL}: `)(String(failure)), left }).toStrictEqual({
    names: true,
    left: skill,
  });
}, Effect.scoped);

const requiresOfReal = Effect.fn(function* requiresOfReal() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* fs.copyFile(path.join(PLUGINS, "package.json"), path.join(root, "package.json"));
  yield* fs.copy(path.join(PLUGINS, "skills"), path.join(root, "skills"));
  yield* generateIntent(root);
  const text = yield* fs.readFileString(
    path.join(root, "skills", "generate-plugin-files", "SKILL.md"),
  );

  expect(text).toContain("requires:\n  - write-plugin-hooks\n");
}, Effect.scoped);

layer(nodeServices)("generateIntent", (it) => {
  it.effect("writes the Intent frontmatter that the body and package.json imply", () =>
    writesExpected(),
  );

  it.effect.each([
    { form: "plain fences", skill: skillWith("---", FIELDS) },
    { form: "spaces after the fences", skill: skillWith("---  ", FIELDS) },
    { form: "CRLF", skill: Str.replaceAll("\n", "\r\n")(skillWith("---", FIELDS)) },
  ])("writes the same twice from a skill with $form", ({ skill }) => writesTheSameTwice(skill));

  it.effect.each([
    { form: "frontmatter that is not YAML", skill: skillWith("---", "name: [demo\n") },
    { form: "a list as frontmatter", skill: skillWith("---", "- demo\n") },
    { form: "no frontmatter", skill: "# demo\n" },
  ])("names and leaves a skill with $form", ({ skill }) => refuses(skill));

  it.effect("writes requires for a published skill that lists a skill of its package", () =>
    requiresOfReal(),
  );
});
