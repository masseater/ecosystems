import { SKILL_FILE } from "@r_masseater/glossary";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Path,
  Result,
  Schema,
  String as Str,
  pipe,
} from "effect";

import { intentSkillText } from "./intent-skill.ts";

/** @hime5 mdlct.generate-intent.skills-directory */
const SKILLS = "skills";

/** @hime5 mdlct.generate-intent.path-separator */
const SEPARATOR = "/";

/** @hime5 mdlct.generate-intent.manifest-schema */
const Manifest = Schema.fromJsonString(
  Schema.Struct({ name: Schema.String, version: Schema.String }),
);

/** @internal */
export const generateIntent = Effect.fn(function* generateIntent(root: string) {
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
      const rewritten = yield* pipe(
        intentSkillText({ text, file, library: manifest.name, version: manifest.version }),
        Result.mapError((reason) => `${file}: ${reason}`),
        Effect.fromResult,
      );
      yield* fs.writeFileString(absolute, rewritten);
    }),
    { concurrency: 1, discard: true },
  );
  return files;
});
