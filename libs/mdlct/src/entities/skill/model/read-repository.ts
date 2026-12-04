import { outputOf } from "@r_masseater/masseater-utils/process";
import type { CommandFailed } from "@r_masseater/masseater-utils/process";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Schema,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import type { ChildProcessSpawner } from "effect/process";

import { skillUrlsOf } from "./links.ts";
import { keyOf, parseSkillUrl } from "./reference.ts";
import { readSkillDocument } from "./skill-document.ts";
import type { Repository, SkillFile } from "./skill-file.ts";

const SKILL_FILE = "SKILL.md";
const MANIFESTS = [".claude-plugin/plugin.json", "package.json"];
const SEPARATOR = "/";
const NUL = "\0";
const ROOT = "";
const LAST_SEGMENT = 1;
const READ_CONCURRENCY = 16;

const Named = Schema.fromJsonString(Schema.Struct({ name: Schema.String }));
const decodeNamed = Schema.decodeUnknownOption(Named);

const segmentsOf = (path: string): readonly string[] =>
  pipe(path, Str.split(SEPARATOR), Arr.filter(Str.isNonEmpty));

const joined = (segments: readonly string[]): string => Arr.join(segments, SEPARATOR);

const directoriesAbove = (file: string): readonly string[] => {
  const parents = pipe(segmentsOf(file), Arr.dropRight(LAST_SEGMENT));
  return Arr.makeBy(parents.length + LAST_SEGMENT, (length) => joined(Arr.take(parents, length)));
};

const inside = (directory: string, name: string): string =>
  joined([...segmentsOf(directory), ...segmentsOf(name)]);

const listFiles = (
  root: string,
): Effect.Effect<
  readonly string[],
  CommandFailed | PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner
> =>
  outputOf({
    command: "git",
    args: ["ls-files", "-z", "--cached", "--others", "--exclude-standard"],
    cwd: root,
  }).pipe(Effect.map((output) => pipe(output, Str.split(NUL), Arr.filter(Str.isNonEmpty))));

const readName = Effect.fn("readName")(function* readName(root: string, file: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs.readFileString(path.join(root, file)).pipe(Effect.option);
  return pipe(
    text,
    Option.flatMap(decodeNamed),
    Option.map((named) => named.name),
  );
});

const packageOf = Effect.fn("packageOf")(function* packageOf(
  root: string,
  paths: ReadonlySet<string>,
  skillFile: string,
) {
  const manifests = pipe(
    directoriesAbove(skillFile),
    Arr.reverse,
    Arr.flatMap((directory) =>
      pipe(
        MANIFESTS,
        Arr.map((name) => inside(directory, name)),
      ),
    ),
    Arr.filter((file) => paths.has(file)),
  );
  const names = yield* Effect.forEach(manifests, (file) => readName(root, file), {
    concurrency: 1,
  });
  return Arr.head(Arr.getSomes(names));
});

const readSkill = Effect.fn("readSkill")(function* readSkill(
  root: string,
  paths: ReadonlySet<string>,
  file: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const owner = yield* packageOf(root, paths, file);
  const text = yield* fs.readFileString(path.join(root, file));
  const directory = pipe(
    segmentsOf(file),
    Arr.dropRight(LAST_SEGMENT),
    Arr.last,
    Option.getOrElse(() => ROOT),
  );
  return pipe(
    owner,
    Option.map((name): SkillFile => ({ file, directory, package: name, text })),
  );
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
    Arr.map(parseSkillUrl),
    Arr.getSomes,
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
  return pipe(found, Arr.map(keyOf));
});

const FIXTURES = "fixtures";

const isSkillFile = (file: string): boolean => {
  const segments = segmentsOf(file);
  return pipe(segments, Arr.last, Option.contains(SKILL_FILE)) && !Arr.contains(segments, FIXTURES);
};

/** @internal */
export const readRepository = Effect.fn("readRepository")(function* readRepository(root: string) {
  const files = yield* listFiles(root);
  const paths = new Set(
    pipe(
      files,
      Arr.flatMap((file) => [...directoriesAbove(file), file]),
    ),
  );
  const read = yield* Effect.forEach(
    pipe(files, Arr.filter(isSkillFile)),
    (file) => readSkill(root, paths, file),
    { concurrency: READ_CONCURRENCY },
  );
  const skills = Arr.getSomes(read);
  const local = new Set(
    pipe(
      skills,
      Arr.map((skill) => keyOf({ package: skill.package, skill: skill.directory })),
    ),
  );
  const installed = yield* installedKeys(root, skills, local);
  const repository: Repository = { paths, skills: new Set([...local, ...installed]) };
  return { skills, repository };
});
