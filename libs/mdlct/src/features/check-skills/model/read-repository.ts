import { outputOf } from "@r_masseater/masseater-utils/process";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { keyOf, parseSkillUrl, readSkillDocument } from "#/entities/skill/index.ts";

import { skillUrlsOf } from "./check-links.ts";
import type { Repository, SkillFile } from "./finding.ts";

const SKIPPED = new Set(["node_modules", ".git"]);
const SKILL_FILE = "SKILL.md";
const MANIFESTS = [".claude-plugin/plugin.json", "package.json"];
const READ_CONCURRENCY = 16;

const Named = Schema.fromJsonString(Schema.Struct({ name: Schema.String }));
const decodeNamed = Schema.decodeUnknownOption(Named);

interface Entry {
  readonly path: string;
  readonly directory: boolean;
}

const walk = (
  root: string,
  relative: string,
): Effect.Effect<readonly Entry[], never, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* walking() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const names = yield* fs
      .readDirectory(path.join(root, relative))
      .pipe(Effect.orElseSucceed((): readonly string[] => []));
    const kept = pipe(
      names,
      Arr.filter((name) => !SKIPPED.has(name)),
      Arr.sort(Str.Order),
    );
    const nested = yield* Effect.forEach(
      kept,
      (name) =>
        Effect.gen(function* entry() {
          const child = relative === "" ? name : `${relative}/${name}`;
          const info = yield* fs.stat(path.join(root, child)).pipe(Effect.option);
          const isDirectory = Option.exists(info, (stat) => stat.type === "Directory");
          const below = isDirectory ? yield* walk(root, child) : [];
          return [{ path: child, directory: isDirectory }, ...below];
        }),
      { concurrency: READ_CONCURRENCY },
    );
    return Arr.flatten(nested);
  });

const parentOf = (path: string): Option.Option<string> => {
  const index = path.lastIndexOf("/");
  return index < 0
    ? path === ""
      ? Option.none()
      : Option.some("")
    : Option.some(path.slice(0, index));
};

const joined = (directory: string, name: string): string =>
  directory === "" ? name : `${directory}/${name}`;

const packageOf = Effect.fn("packageOf")(function* packageOf(
  root: string,
  paths: ReadonlySet<string>,
  start: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  let directory: Option.Option<string> = Option.some(start);
  while (Option.isSome(directory)) {
    const current = directory.value;
    for (const manifest of MANIFESTS) {
      const file = joined(current, manifest);
      if (paths.has(file)) {
        const text = yield* fs.readFileString(path.join(root, file)).pipe(Effect.option);
        const name = Option.flatMap(text, decodeNamed);
        if (Option.isSome(name)) {
          return Option.some(name.value.name);
        }
      }
    }
    directory = parentOf(current);
  }
  return Option.none<string>();
});

const readSkill = Effect.fn("readSkill")(function* readSkill(
  root: string,
  paths: ReadonlySet<string>,
  file: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const skillDirectory = Option.getOrElse(parentOf(file), () => "");
  const owner = yield* packageOf(root, paths, skillDirectory);
  const text = yield* fs.readFileString(path.join(root, file)).pipe(Effect.orDie);
  const directory = pipe(
    skillDirectory,
    Str.split("/"),
    Arr.last,
    Option.getOrElse(() => ""),
  );
  return Option.map(owner, (name): SkillFile => ({ file, directory, package: name, text }));
});

const installedKeys = Effect.fn("installedKeys")(function* installedKeys(
  root: string,
  skills: readonly SkillFile[],
  known: ReadonlySet<string>,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const wanted = pipe(
    skills,
    Arr.flatMap((skill) => skillUrlsOf(readSkillDocument(skill.text))),
    Arr.filterMap((url) => Result.fromOption(parseSkillUrl(url), () => undefined)),
    Arr.dedupeWith((left, right) => keyOf(left) === keyOf(right)),
    Arr.filter((reference) => !known.has(keyOf(reference))),
  );
  const found = yield* Effect.filter(
    wanted,
    (reference) =>
      fs
        .exists(
          path.join(root, "node_modules", reference.package, "skills", reference.skill, SKILL_FILE),
        )
        .pipe(Effect.orElseSucceed(() => false)),
    { concurrency: READ_CONCURRENCY },
  );
  return Arr.map(found, keyOf);
});

const ancestorsOf = (file: string): readonly Entry[] =>
  pipe(
    file,
    Str.split("/"),
    Arr.dropRight(1),
    Arr.scan("", (directory, part) => joined(directory, part)),
    Arr.drop(1),
    Arr.map((path) => ({ path, directory: true })),
  );

const listed = (output: string): readonly Entry[] => {
  const files = pipe(output, Str.split("\0"), Arr.filter(Str.isNonEmpty));
  return pipe(
    files,
    Arr.flatMap((file) => [...ancestorsOf(file), { path: file, directory: false }]),
    Arr.dedupeWith((left, right) => left.path === right.path),
  );
};

const entriesOf = (root: string) =>
  outputOf({
    command: "git",
    args: ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    cwd: root,
  }).pipe(
    Effect.map(listed),
    Effect.catch(() => walk(root, "")),
  );

/** @internal */
export const readRepository = Effect.fn("readRepository")(function* readRepository(root: string) {
  const entries = yield* entriesOf(root);
  const paths = new Set(Arr.map(entries, (entry) => entry.path));
  const files = pipe(
    entries,
    Arr.filter(
      (entry) =>
        !entry.directory &&
        (entry.path === SKILL_FILE || Str.endsWith(`/${SKILL_FILE}`)(entry.path)),
    ),
    Arr.map((entry) => entry.path),
  );
  const read = yield* Effect.forEach(files, (file) => readSkill(root, paths, file), {
    concurrency: READ_CONCURRENCY,
  });
  const skills = Arr.getSomes(read);
  const local = new Set(
    Arr.map(skills, (skill) => keyOf({ package: skill.package, skill: skill.directory })),
  );
  const installed = yield* installedKeys(root, skills, local);
  const repository: Repository = { paths, skills: new Set([...local, ...installed]) };
  return { skills, repository };
});
