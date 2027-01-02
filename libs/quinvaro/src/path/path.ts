import { SCRIPT_EXTENSIONS, TEST_FILE_MARKER } from "@r_masseater/glossary";
import { Array as Arr, Number as Num, Option, Schema, String as Str, pipe } from "effect";

/** @hime5 quinvaro.path.separator */
const SEPARATOR = "/";

/** @hime5 quinvaro.path.whole-trees */
const WHOLE_TREES: readonly string[] = ["", "."];

/** @hime5 quinvaro.path.extension */
const EXTENSION = ".";

/** @hime5 quinvaro.path.backslash */
const BACKSLASH = "\\";

/** @hime5 quinvaro.path.start */
const START = 0;

/** @hime5 quinvaro.path.step */
const STEP = 1;

/** @hime5 quinvaro.path.root-length */
const ROOT_LENGTH = 1;

/** @hime5 quinvaro.path.leading-segments */
const LEADING_SEGMENTS = 1;

/** @hime5 quinvaro.path.test-file-suffixes */
const TEST_FILE_SUFFIXES: readonly string[] = pipe(
  SCRIPT_EXTENSIONS,
  Arr.map((extension) => `${TEST_FILE_MARKER}${extension}`),
);

/** @hime5 quinvaro.path.relative-names */
const RELATIVE_NAMES: readonly string[] = [".", ".."];

/** @hime5 quinvaro.path.relative-prefixes */
const RELATIVE_PREFIXES: readonly string[] = ["./", "../"];

/** @hime5 quinvaro.path.slash-sides */
export interface SlashSides {
  readonly leading?: boolean;
  readonly trailing?: boolean;
}

/** @hime5 quinvaro.path.test-file-options */
export interface TestFileOptions {
  readonly suffixes: readonly string[];
}

export const toPosix = Str.replaceAll(BACKSLASH, SEPARATOR);

export const decodedSegment = (segment: string): string =>
  Option.getOrElse(Schema.decodeOption(Schema.StringFromUriComponent)(segment), () => segment);

export const segments = (path: string): Arr.NonEmptyReadonlyArray<string> =>
  Str.split(path, SEPARATOR);

const leadingEnd = (path: string): number => {
  let index = START;
  while (Str.at(index)(path).pipe(Option.contains(SEPARATOR))) {
    index += STEP;
  }
  return index;
};

const trailingStart = (path: string, floor: number): number => {
  let index = path.length;
  while (index > floor && Str.at(index - STEP)(path).pipe(Option.contains(SEPARATOR))) {
    index -= STEP;
  }
  return index;
};

const withoutEndSlashes = (path: string): string =>
  Str.slice(START, trailingStart(path, ROOT_LENGTH))(path);

const withEndSlash = (directory: string): string => {
  if (Str.endsWith(SEPARATOR)(directory)) {
    return directory;
  }
  return `${directory}${SEPARATOR}`;
};

const prefixOf = (directory: string): string => {
  if (Arr.contains(WHOLE_TREES, directory)) {
    return "";
  }
  return withEndSlash(directory);
};

export const joinAll = (parts: readonly string[]): string => Arr.join(parts, SEPARATOR);

export const join =
  (directory: string) =>
  (name: string): string => {
    if (Str.isEmpty(directory) || Str.isEmpty(name)) {
      return `${directory}${name}`;
    }
    return `${withEndSlash(directory)}${name}`;
  };

export const parent = (path: string): string => {
  const trimmed = withoutEndSlashes(path);
  return pipe(
    trimmed,
    Str.lastIndexOf(SEPARATOR),
    Option.filter(() => trimmed !== SEPARATOR),
    Option.map((slash) => Str.slice(START, Num.max(slash, ROOT_LENGTH))(trimmed)),
    Option.map(withoutEndSlashes),
    Option.getOrElse(() => ""),
  );
};

export const ancestors = (path: string): readonly string[] => {
  const above: string[] = [];
  let directory = path;
  do {
    directory = parent(directory);
    above.push(directory);
  } while (Str.isNonEmpty(directory));
  return above;
};

export const baseName = (path: string): string =>
  pipe(
    segments(path),
    Arr.filter(Str.isNonEmpty),
    Arr.last,
    Option.getOrElse(() => ""),
  );

export const stem = (name: string): string =>
  pipe(
    Str.split(name, EXTENSION),
    Arr.head,
    Option.getOrElse(() => name),
  );

export const extensionOf = (path: string): Option.Option<string> => {
  const name = baseName(path);
  return pipe(
    name,
    Str.lastIndexOf(EXTENSION),
    Option.filter((dot) => dot > START && !Arr.contains(RELATIVE_NAMES, name)),
    Option.map((dot) => Str.slice(dot)(name)),
  );
};

export const withoutExtension = (path: string): string =>
  pipe(
    extensionOf(path),
    Option.match({
      onNone: () => path,
      onSome: (extension) => {
        const end = trailingStart(path, START);
        return `${Str.slice(START, end - extension.length)(path)}${Str.slice(end)(path)}`;
      },
    }),
  );

export const hasExtension =
  (extensions: Iterable<string>) =>
  (path: string): boolean => {
    const wanted = new Set(extensions);
    return pipe(
      extensionOf(path),
      Option.exists((extension) => wanted.has(extension)),
    );
  };

export const afterPrefix =
  (prefix: string) =>
  (text: string): Option.Option<string> =>
    pipe(Option.liftPredicate(text, Str.startsWith(prefix)), Option.map(Str.slice(prefix.length)));

export const isInside = (directory: string): ((path: string) => boolean) => {
  const base = withoutEndSlashes(directory);
  const prefix = prefixOf(base);
  return (path) => withoutEndSlashes(path) !== base && Str.startsWith(prefix)(path);
};

export const isWithin = (directory: string): ((path: string) => boolean) => {
  const base = withoutEndSlashes(directory);
  const inside = isInside(directory);
  return (path) => withoutEndSlashes(path) === base || inside(path);
};

export const below = (directory: string): ((path: string) => Option.Option<string>) => {
  const rest = afterPrefix(prefixOf(withoutEndSlashes(directory)));
  const inside = isInside(directory);
  return (path) => pipe(Option.liftPredicate(path, inside), Option.flatMap(rest));
};

export const relativeTo =
  (root: string) =>
  (file: string): Option.Option<string> =>
    below(toPosix(root))(toPosix(file));

export const withoutPrefix =
  (prefix: string) =>
  (text: string): string =>
    Option.getOrElse(afterPrefix(prefix)(text), () => text);

export const withoutSuffix =
  (suffix: string) =>
  (text: string): string => {
    if (Str.endsWith(suffix)(text)) {
      return Str.slice(START, text.length - suffix.length)(text);
    }
    return text;
  };

export const trimSlashes =
  ({ leading = false, trailing = false }: SlashSides) =>
  (path: string): string => {
    let start = START;
    if (leading) {
      start = leadingEnd(path);
    }
    let end = path.length;
    if (trailing) {
      end = trailingStart(path, start);
    }
    return Str.slice(start, end)(path);
  };

export const afterFirstSegment = (path: string): string =>
  joinAll(Arr.drop(segments(path), LEADING_SEGMENTS));

export const withinAny =
  (directories: readonly string[]) =>
  (path: string): boolean =>
    pipe(
      directories,
      Arr.some((directory) => isWithin(directory)(path)),
    );

export const startsWithAny =
  (prefixes: readonly string[]) =>
  (text: string): boolean =>
    pipe(
      prefixes,
      Arr.some((prefix) => Str.startsWith(prefix)(text)),
    );

export const endsWithAny =
  (suffixes: readonly string[]) =>
  (text: string): boolean =>
    pipe(
      suffixes,
      Arr.some((suffix) => Str.endsWith(suffix)(text)),
    );

export const includesAny =
  (parts: readonly string[]) =>
  (text: string): boolean =>
    pipe(
      parts,
      Arr.some((part) => Str.includes(part)(text)),
    );

export const isTestFile = (
  path: string,
  { suffixes = TEST_FILE_SUFFIXES }: Partial<TestFileOptions> = {},
): boolean => endsWithAny(suffixes)(path);

export const isRelativeSpecifier = (specifier: string): boolean =>
  Arr.contains(RELATIVE_NAMES, specifier) || startsWithAny(RELATIVE_PREFIXES)(specifier);
