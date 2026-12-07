import { Array as Arr, Match, String as Str, pipe } from "effect";

/**
 * Character that splits a repository path into its directories.
 * @hime5 mdlct.paths.separator
 */
const SEPARATOR = "/";

/**
 * Path segment that climbs to the enclosing directory.
 * @hime5 mdlct.paths.parent
 */
const PARENT = "..";

/**
 * Path segment that stays in the same directory.
 * @hime5 mdlct.paths.current
 */
const CURRENT = ".";

/**
 * Count of trailing segments dropped to go up one directory.
 * @hime5 mdlct.paths.last-segment
 */
const LAST_SEGMENT = 1;

/**
 * Moves one step along a relative path, climbing for a parent segment and ignoring empty or current
 * ones.
 */
const stepInto = (parts: readonly string[], part: string): readonly string[] =>
  Match.value(part).pipe(
    Match.when(PARENT, () => Arr.dropRight(parts, LAST_SEGMENT)),
    Match.when(CURRENT, () => parts),
    Match.when("", () => parts),
    Match.orElse((name) => Arr.append(parts, name)),
  );

/**
 * Resolves a relative link against the directory of the document it appears in.
 * @internal
 */
export const joinPath = (directory: string, relative: string): string => {
  let parts: readonly string[] = [];
  for (const part of Str.split(SEPARATOR)(`${directory}${SEPARATOR}${relative}`)) {
    parts = stepInto(parts, part);
  }
  return Arr.join(parts, SEPARATOR);
};

/**
 * Folder that holds a document, so its relative links can be resolved from there.
 * @internal
 */
export const directoryOf = (file: string): string =>
  pipe(file, Str.split(SEPARATOR), Arr.dropRight(LAST_SEGMENT), Arr.join(SEPARATOR));
