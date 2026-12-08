import { Array as Arr, Option, String as Str, pipe } from "effect";

/**
 * Separates the parts of a POSIX path.
 * @hime5 path-kit.path.separator
 */
export const SEPARATOR = "/";

/**
 * Path of the current directory.
 * @hime5 path-kit.path.root
 */
const ROOT = ".";

/**
 * Separates a file's name from its extensions.
 * @hime5 path-kit.path.extension
 */
const EXTENSION = ".";

/**
 * Separates the parts of a Windows path.
 * @hime5 path-kit.path.backslash
 */
const BACKSLASH = "\\";

/**
 * Count of no path segments.
 * @hime5 path-kit.path.none
 */
const NONE = 0;

/**
 * One path segment, the last one dropped to get a parent.
 * @hime5 path-kit.path.one
 */
const ONE = 1;

/** Turns Windows separators into POSIX ones. */
export const toPosix = Str.replaceAll(BACKSLASH, SEPARATOR);

/** Splits a path into its parts. */
export const segments = (path: string): Arr.NonEmptyReadonlyArray<string> =>
  Str.split(path, SEPARATOR);

/** Joins parts into a path. */
export const joinAll = (parts: readonly string[]): string => Arr.join(parts, SEPARATOR);

/** Joins a directory and a name, skipping an empty directory. */
export const join =
  (directory: string) =>
  (name: string): string =>
    Arr.join(Arr.filter([directory, name], Str.isNonEmpty), SEPARATOR);

/** Finds the directory that holds a path. */
export const parent = (path: string): string => joinAll(Arr.dropRight(segments(path), ONE));

/** Lists every directory above a path, nearest first. */
export const ancestors = (path: string): readonly string[] => {
  const parts = Arr.dropRight(segments(path), ONE);
  return pipe(
    Arr.range(NONE, parts.length),
    Arr.reverse,
    Arr.map((count) => joinAll(Arr.take(parts, count))),
  );
};

/** Finds the last part of a path. */
export const baseName = (path: string): string =>
  pipe(
    segments(path),
    Arr.filter(Str.isNonEmpty),
    Arr.last,
    Option.getOrElse(() => ""),
  );

/** Finds a file name without any extensions. */
export const stem = (name: string): string =>
  pipe(
    Str.split(name, EXTENSION),
    Arr.head,
    Option.getOrElse(() => name),
  );

/** Reads the rest of a text after a prefix, if it starts with it. */
export const afterPrefix =
  (prefix: string) =>
  (text: string): Option.Option<string> =>
    pipe(Option.liftPredicate(text, Str.startsWith(prefix)), Option.map(Str.slice(prefix.length)));

/** Tells whether a path is a directory or inside it. */
export const isWithin =
  (directory: string) =>
  (path: string): boolean =>
    Str.isEmpty(directory) ||
    path === directory ||
    Str.startsWith(`${directory}${SEPARATOR}`)(path);

/** Tells whether a path lies inside a directory without being it. */
export const isInside =
  (directory: string) =>
  (path: string): boolean =>
    path !== directory && (directory === ROOT || isWithin(directory)(path));

/** Reads a path relative to a directory it lies under. */
export const below =
  (directory: string) =>
  (path: string): Option.Option<string> =>
    pipe(
      Option.liftPredicate(path, () => Str.isEmpty(directory)),
      Option.orElse(() => afterPrefix(`${directory}${SEPARATOR}`)(path)),
    );

/** Reads a file path relative to a root, in POSIX form. */
export const relativeTo =
  (root: string) =>
  (file: string): Option.Option<string> =>
    below(toPosix(root))(toPosix(file));
