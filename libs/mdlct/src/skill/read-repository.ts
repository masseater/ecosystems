import { outputOf } from "@r_masseater/node-repo/process";
import type { CommandFailed } from "@r_masseater/node-repo/process";
import { Array as Arr, Effect, FileSystem, Path, String as Str, pipe } from "effect";
import type { PlatformError } from "effect";
import type { ChildProcessSpawner } from "effect/process";

/**
 * Character that splits a repository path into its directories.
 * @hime5 mdlct.read-repository.separator
 */
const SEPARATOR = "/";

/**
 * Character git puts between file names when listing them with -z.
 * @hime5 mdlct.read-repository.nul
 */
const NUL = "\0";

/**
 * How many skill documents are read from disk at once.
 * @hime5 mdlct.read-repository.read-concurrency
 */
const READ_CONCURRENCY = 16;

/**
 * Matches Markdown files inside a skill folder under a skills directory.
 * @hime5 mdlct.read-repository.skill-document
 */
const SKILL_DOCUMENT = /(?:^|\/)skills\/[^/]+\/.+\.md$/u;

/**
 * Directory name of test inputs, whose Markdown is not a real skill.
 * @hime5 mdlct.read-repository.fixtures
 */
const FIXTURES = "fixtures";

/** Splits a path into its directory and file names. */
const segmentsOf = (path: string): readonly string[] =>
  pipe(path, Str.split(SEPARATOR), Arr.filter(Str.isNonEmpty));

/** Lists the files git tracks or would track in a repository, honoring its ignore rules. */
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

/** Tells whether a file is a skill's Markdown and not a test fixture. */
const isSkillDocument = (file: string): boolean =>
  SKILL_DOCUMENT.test(file) && !Arr.contains(segmentsOf(file), FIXTURES);

/**
 * A skill's Markdown file with its path in the repository and its text.
 * @internal
 */
export interface SkillDocumentFile {
  readonly file: string;
  readonly text: string;
}

/**
 * Reads every skill Markdown file in a repository so the checks can inspect them.
 * @internal
 */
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
