import { Array as Arr, Option, String, pipe } from "effect";

/** Rust source file read from the repository, with its path and text. */
export interface RustFile {
  readonly path: string;
  readonly source: string;
}

/**
 * Rust item declared by hand under a name that generated Rust bindings already declare, with where
 * it was found.
 */
export interface Copy {
  readonly path: string;
  readonly line: number;
  readonly name: string;
}

/** Item name found in Rust source and the offset where its declaration starts. */
interface Declared {
  readonly name: string;
  readonly index: number;
}

/**
 * Pattern of a Rust struct, enum, type alias, const or static declaration, optionally public, that
 * captures the declared name and skips const functions.
 * @hime5 node-repo.copies.declaration
 */
const DECLARATION =
  /^[ \t]*(?:pub(?:\([^)]*\))?[ \t]+)?(?:struct|enum|type|const(?![ \t]+(?:fn|unsafe|async|extern)\b)|static)[ \t]+(?<name>[A-Za-z_]\w*)/gmu;

/**
 * Offset of the first character of a source text.
 * @hime5 node-repo.copies.start
 */
const START = 0;

/** Lists the item names a Rust source declares and their offsets. */
const declaredIn = (source: string): readonly Declared[] =>
  pipe(
    Arr.fromIterable(String.matchAll(DECLARATION)(source)),
    Arr.flatMap((found) =>
      pipe(
        Option.fromNullishOr(found.groups),
        Option.flatMap(({ name }) => Option.fromNullishOr(name)),
        Option.map((name) => ({ name, index: found.index ?? START })),
        Option.toArray,
      ),
    ),
  );

/** Turns an offset into a Rust source into its one-based line number. */
const lineAt =
  (source: string) =>
  (index: number): number =>
    pipe(source, String.slice(START, index), String.split("\n"), Arr.length);

/** Finds the items of one Rust file that redeclare a name of the generated bindings. */
const copiesIn =
  (generated: readonly string[]) =>
  ({ path, source }: RustFile): readonly Copy[] =>
    pipe(
      declaredIn(source),
      Arr.filter(({ name }) => pipe(generated, Arr.contains(name))),
      Arr.map(({ name, index }) => ({ path, line: lineAt(source)(index), name })),
    );

/**
 * Finds every hand-written Rust item that duplicates one from the generated bindings, so they can
 * be reported instead of drifting apart.
 */
export const copiesOf =
  (generated: string) =>
  (files: readonly RustFile[]): readonly Copy[] => {
    const names = pipe(
      declaredIn(generated),
      Arr.map(({ name }) => name),
    );
    return pipe(files, Arr.flatMap(copiesIn(names)));
  };
