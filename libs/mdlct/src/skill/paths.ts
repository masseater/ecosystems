import { Array as Arr, Match, String as Str, pipe } from "effect";

/** @hime5 mdlct.paths.separator Character that splits a repository path into its directories. */
const SEPARATOR = "/";

/** @hime5 mdlct.paths.parent Path segment that climbs to the enclosing directory. */
const PARENT = "..";

/** @hime5 mdlct.paths.current Path segment that stays in the same directory. */
const CURRENT = ".";

/** @hime5 mdlct.paths.last-segment Count of trailing segments dropped to go up one directory. */
const LAST_SEGMENT = 1;

const stepInto = (parts: readonly string[], part: string): readonly string[] =>
  Match.value(part).pipe(
    Match.when(PARENT, () => Arr.dropRight(parts, LAST_SEGMENT)),
    Match.when(CURRENT, () => parts),
    Match.when("", () => parts),
    Match.orElse((name) => Arr.append(parts, name)),
  );

/** @internal */
export const joinPath = (directory: string, relative: string): string => {
  let parts: readonly string[] = [];
  for (const part of Str.split(SEPARATOR)(`${directory}${SEPARATOR}${relative}`)) {
    parts = stepInto(parts, part);
  }
  return Arr.join(parts, SEPARATOR);
};

/** @internal */
export const directoryOf = (file: string): string =>
  pipe(file, Str.split(SEPARATOR), Arr.dropRight(LAST_SEGMENT), Arr.join(SEPARATOR));
