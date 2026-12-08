import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Option, Path, pipe, Schema } from "effect";
import { expect } from "vite-plus/test";

import { NoSkillsError } from "./no-skills-error.ts";
import { readBook, readBooks } from "./read-book.ts";

/** Serializes a value as JSON text for fixture manifests. */
const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** Writes a minimal SKILL.md with frontmatter for a skill of a given name. */
const skillText = (name: string): string =>
  `---\nname: ${name}\ndescription: Use when ${name}.\nmetadata:\n  type: core\n---\n\n# ${name}\n`;

/** Writes a file under a fixture root, creating its folders. */
const write = Effect.fn("write")(function* write(root: string, file: string, text: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const target = path.join(root, file);
  yield* fileSystem.makeDirectory(path.dirname(target), { recursive: true });
  yield* fileSystem.writeFileString(target, text);
});

/** Writes a fixture package.json with fixed fields and any extra ones a case needs. */
const writeManifest = Effect.fn("writeManifest")(function* writeManifest(
  root: string,
  extra: Readonly<Record<string, unknown>>,
) {
  const manifest = { name: "@scope/pkg", version: "1.2.3", description: "A package", ...extra };
  const text = yield* encodeJson(manifest);
  yield* write(root, "package.json", text);
});

/**
 * A scoped temporary folder that each case builds its package in.
 * @hime5 intent-book.test.read-book.temp-root
 */
const tempRoot = Effect.gen(function* tempRoot() {
  const fileSystem = yield* FileSystem.FileSystem;
  return yield* fileSystem.makeTempDirectoryScoped();
});

/** Reads the name of a skill. */
const nameOf = (skill: { readonly name: string }): string => skill.name;

/** Lists the skill names of a book in order. */
const namesOf = (book: {
  readonly skills: readonly { readonly name: string }[];
}): readonly string[] => pipe(book.skills, Arr.map(nameOf));

/** Writes skills with references, a nested skill and a stray non-Markdown file. */
const writeSkills = Effect.fn("writeSkills")(function* writeSkills(root: string) {
  yield* write(root, "skills/alpha/SKILL.md", skillText("alpha"));
  yield* write(root, "skills/alpha/references/deep.md", "# Deep\n");
  yield* write(root, "skills/group/SKILL.md", skillText("group"));
  yield* write(root, "skills/group/child/SKILL.md", skillText("child"));
  yield* write(root, "skills/group/notes.txt", "not a skill");
});

/**
 * Checks that a package's repository, description, nested skills and references are read.
 * @hime5 intent-book.test.read-book.reads-nested-skills
 */
const readsNestedSkills = Effect.gen(function* readsNestedSkills() {
  const root = yield* tempRoot;
  yield* writeManifest(root, {
    repository: { type: "git", url: "git+https://github.com/o/r.git" },
  });
  yield* writeSkills(root);
  const book = yield* readBook(root);
  const alpha = pipe(
    book.skills,
    Arr.findFirst((skill) => skill.name === "alpha"),
  );

  expect(book.repository).toStrictEqual(Option.some("https://github.com/o/r"));
  expect(book.description).toBe("A package");
  expect(namesOf(book)).toStrictEqual(["alpha", "group", "group/child"]);

  const references = pipe(
    alpha,
    Option.map((skill) => skill.references),
  );

  expect(references).toStrictEqual(Option.some([{ file: "references/deep.md", text: "# Deep\n" }]));
}).pipe(Effect.scoped);

/**
 * Checks that a github shorthand repository becomes a full GitHub URL.
 * @hime5 intent-book.test.read-book.reads-shorthand
 */
const readsShorthand = Effect.gen(function* readsShorthand() {
  const root = yield* tempRoot;
  yield* writeManifest(root, { repository: "github:o/r" });
  yield* write(root, "skills/alpha/SKILL.md", skillText("alpha"));
  const book = yield* readBook(root);

  expect(book.repository).toStrictEqual(Option.some("https://github.com/o/r"));
}).pipe(Effect.scoped);

/**
 * Checks that a package with no skills folder fails with NoSkillsError.
 * @hime5 intent-book.test.read-book.fails-without-skills
 */
const failsWithoutSkills = Effect.gen(function* failsWithoutSkills() {
  const root = yield* tempRoot;
  yield* writeManifest(root, {});
  const failure = yield* readBook(root).pipe(Effect.flip);

  expect(failure).toBeInstanceOf(NoSkillsError);
}).pipe(Effect.scoped);

/**
 * Checks that a SKILL.md without frontmatter fails naming the skill.
 * @hime5 intent-book.test.read-book.fails-on-malformed-skill
 */
const failsOnMalformedSkill = Effect.gen(function* failsOnMalformedSkill() {
  const root = yield* tempRoot;
  yield* writeManifest(root, {});
  yield* write(root, "skills/bad/SKILL.md", "no frontmatter");
  const failure = yield* readBook(root).pipe(Effect.flip);

  expect(failure).toMatchObject({ skill: "bad" });
}).pipe(Effect.scoped);

/**
 * Writes a skill with Markdown files in subfolders, a script, a nested skill and an _artifacts
 * folder.
 */
const writeMarkdownSkills = Effect.fn("writeMarkdownSkills")(function* writeMarkdownSkills(
  root: string,
) {
  yield* writeManifest(root, {
    repository: { type: "git", url: "git+https://github.com/o/r.git", directory: "packages/pkg" },
  });
  yield* write(root, "skills/alpha/SKILL.md", skillText("alpha"));
  yield* write(root, "skills/alpha/notes.md", "# Notes\n");
  yield* write(root, "skills/alpha/scripts/guide.md", "# Guide\n");
  yield* write(root, "skills/alpha/scripts/run.sh", "echo\n");
  yield* write(root, "skills/alpha/inner/SKILL.md", skillText("inner"));
  yield* write(root, "skills/alpha/inner/own.md", "# Own\n");
  yield* write(root, "skills/_artifacts/skill_spec.md", "# Spec\n");
});

/**
 * Checks that a skill's references are all its Markdown files except those of nested skills and
 * _artifacts, and that the repository directory is kept.
 * @hime5 intent-book.test.read-book.reads-every-markdown
 */
const readsEveryMarkdownOfASkill = Effect.gen(function* readsEveryMarkdownOfASkill() {
  const root = yield* tempRoot;
  yield* writeMarkdownSkills(root);
  const book = yield* readBook(root);
  const filesOf = (name: string): readonly string[] =>
    pipe(
      book.skills,
      Arr.filter((skill) => skill.name === name),
      Arr.flatMap((skill) => skill.references),
      Arr.map((reference) => reference.file),
    );

  expect(namesOf(book)).toStrictEqual(["alpha", "alpha/inner"]);
  expect(filesOf("alpha")).toStrictEqual(["notes.md", "scripts/guide.md"]);
  expect(filesOf("alpha/inner")).toStrictEqual(["own.md"]);
  expect(book.directory).toStrictEqual(Option.some("packages/pkg"));
}).pipe(Effect.scoped);

/**
 * A minimal package.json shared by the two fixture packages.
 * @hime5 intent-book.test.read-book.manifest
 */
const MANIFEST = '{"name":"@scope/pkg","version":"1.0.0"}';

/** Writes one package that ships a skill and one that ships none. */
const writeTwoPackages = Effect.fn("writeTwoPackages")(function* writeTwoPackages(root: string) {
  yield* write(root, "with/package.json", MANIFEST);
  yield* write(root, "with/skills/alpha/SKILL.md", skillText("alpha"));
  yield* write(root, "without/package.json", MANIFEST);
});

/**
 * Checks that reading several packages skips and reports those without skills.
 * @hime5 intent-book.test.read-book.skips-packages-without-skills
 */
const skipsPackagesWithoutSkills = Effect.gen(function* skipsPackagesWithoutSkills() {
  const root = yield* tempRoot;
  yield* writeTwoPackages(root);
  const given = [`${root}/with`, `${root}/without`];
  const read = yield* readBooks(given);

  expect(pipe(read.books, Arr.flatMap(namesOf))).toStrictEqual(["alpha"]);
  expect(read.skipped).toStrictEqual([`${root}/without`]);
}).pipe(Effect.scoped);

/**
 * Checks that reading fails with NoSkillsError when none of the given packages ships skills.
 * @hime5 intent-book.test.read-book.fails-when-no-package-ships-skills
 */
const failsWhenNoPackageShipsSkills = Effect.gen(function* failsWhenNoPackageShipsSkills() {
  const root = yield* tempRoot;
  yield* writeTwoPackages(root);
  const alone = yield* readBooks([`${root}/without`]).pipe(Effect.flip);
  const both = yield* readBooks([`${root}/without`, `${root}/without`]).pipe(Effect.flip);

  expect(alone).toBeInstanceOf(NoSkillsError);
  expect(both).toBeInstanceOf(NoSkillsError);
}).pipe(Effect.scoped);

layer(nodeServices)("readBook", (it) => {
  it.effect(
    "reads every Markdown file of a skill except nested skills and _artifacts",
    () => readsEveryMarkdownOfASkill,
  );

  it.effect("reads a package, its skills, nested skills and references", () => readsNestedSkills);

  it.effect("accepts a repository written as a shorthand", () => readsShorthand);

  it.effect("fails when the package ships no skills", () => failsWithoutSkills);

  it.effect(
    "skips packages without skills when several are given",
    () => skipsPackagesWithoutSkills,
  );

  it.effect(
    "fails when none of the given packages ships skills",
    () => failsWhenNoPackageShipsSkills,
  );

  it.effect("fails with the skill name when a SKILL.md is malformed", () => failsOnMalformedSkill);
});
