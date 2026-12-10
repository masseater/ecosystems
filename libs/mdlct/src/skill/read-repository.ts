import { outputOf } from "@r_masseater/node-repo/process";
import type { CommandFailed } from "@r_masseater/node-repo/process";
import { Array as Arr, Effect, FileSystem, Option, Path, String as Str, pipe } from "effect";
import type { PlatformError } from "effect";
import type { ChildProcessSpawner } from "effect/process";

/** @hime5 mdlct.read-repository.separator */
const SEPARATOR = "/";

/** @hime5 mdlct.read-repository.nul */
const NUL = "\0";

/** @hime5 mdlct.read-repository.read-concurrency */
const READ_CONCURRENCY = 16;

/** @hime5 mdlct.read-repository.skill-document */
const SKILLS = "skills";

/** @hime5 mdlct.read-repository.markdown */
const MARKDOWN = ".md";

/** @hime5 mdlct.read-repository.min-depth */
const TWO = 2;

/** @hime5 mdlct.read-repository.fixtures */
const FIXTURES = "fixtures";

const segmentsOf = (path: string): readonly string[] =>
  pipe(path, Str.split(SEPARATOR), Arr.filter(Str.isNonEmpty));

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

const isSkillDocument = (file: string): boolean => {
  if (!Str.endsWith(MARKDOWN)(file)) {
    return false;
  }
  const parts = segmentsOf(file);
  if (Arr.contains(parts, FIXTURES)) {
    return false;
  }
  return Option.exists(
    Arr.findFirstIndex(parts, (part) => part === SKILLS),
    (index) => parts.length > index + TWO,
  );
};

/**
 * @hime5 mdlct.read-repository.skill-document-file
 * @internal
 */
export interface SkillDocumentFile {
  readonly file: string;
  readonly text: string;
}

/** @internal */
export const readSkillDocuments = Effect.fn("readSkillDocuments")(function* readSkillDocuments(
  root: string,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const files = yield* listFiles(root);
  return yield* Effect.forEach(
    pipe(files, Arr.filter(isSkillDocument)),
    (file) =>
      Effect.map(fs.readFileString(path.join(root, file)), (text): SkillDocumentFile => ({
        file,
        text,
      })),
    { concurrency: READ_CONCURRENCY },
  );
});
