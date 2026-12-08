import { Array as Arr, Effect, FileSystem, Path, Schema, String as Str, pipe } from "effect";

import { intentSkillText } from "./intent-skill.ts";

/**
 * Directory under a package root where its agent skills live, scanned for files to rewrite.
 * @hime5 mdlct.generate-intent.skills-directory
 */
const SKILLS = "skills";

/**
 * File name that marks a skill entry point, so only those files get Intent frontmatter.
 * @hime5 mdlct.generate-intent.skill-file
 */
const SKILL_FILE = "SKILL.md";

/**
 * Forward slash used to build package-relative skill paths independent of the operating system.
 * @hime5 mdlct.generate-intent.path-separator
 */
const SEPARATOR = "/";

/** Shape of package.json fields read to stamp each skill with its library name and version. */
const Manifest = Schema.fromJsonString(
  Schema.Struct({ name: Schema.String, version: Schema.String }),
);

/**
 * Rewrites every skill file of a package in place with Intent frontmatter and returns the files it
 * changed.
 * @internal
 */
export const generateIntent = Effect.fn("generateIntent")(function* generateIntent(root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const manifest = yield* fs
    .readFileString(path.join(root, "package.json"))
    .pipe(Effect.flatMap(Schema.decodeEffect(Manifest)));
  const skills = path.join(root, SKILLS);
  const listed = yield* fs.readDirectory(skills, { recursive: true });
  const files = pipe(
    listed,
    Arr.filter((entry) => path.basename(entry) === SKILL_FILE),
    Arr.map((entry) => Arr.join([SKILLS, ...Str.split(path.sep)(entry)], SEPARATOR)),
  );
  yield* Effect.forEach(
    files,
    Effect.fnUntraced(function* rewrite(file: string) {
      const absolute = path.join(root, file);
      const text = yield* fs.readFileString(absolute);
      yield* fs.writeFileString(
        absolute,
        intentSkillText({ text, file, library: manifest.name, version: manifest.version }),
      );
    }),
    { concurrency: 1, discard: true },
  );
  return files;
});
