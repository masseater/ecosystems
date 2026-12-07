import { Array as Arr, Option, String as Str, pipe } from "effect";

/**
 * Reduces a workflow's shell setting to the bare program name, dropping its arguments and
 * directory, so shells can be compared whatever path or flags were written.
 */
export const normalizeShell = (shell: string): string => {
  const head = Option.getOrElse(Arr.head(Str.split(" ")(shell)), () => shell);
  return pipe(
    Str.split("/")(head),
    Arr.last,
    Option.filter(Str.isNonEmpty),
    Option.getOrElse(() => head),
  );
};
