import { Array as Arr, Match, String as Str, pipe } from "effect";

const SEPARATOR = "/";
const PARENT = "..";
const CURRENT = ".";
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
