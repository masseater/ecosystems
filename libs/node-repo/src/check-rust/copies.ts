import { Array as Arr, Effect, pipe } from "effect";

import { rustDeclarations } from "#/check-rust/rust-declarations.ts";
import type { RustFileFailed } from "#/check-rust/rust-file-failed.ts";

/** @hime5 node-repo.copies.rust-file */
export interface RustFile {
  readonly path: string;
  readonly source: string;
}

/** @hime5 node-repo.copies.copy */
export interface Copy {
  readonly path: string;
  readonly line: number;
  readonly name: string;
}

const copiesIn =
  (generated: readonly string[]) =>
  ({ path, source }: RustFile): Effect.Effect<readonly Copy[], RustFileFailed> =>
    pipe(
      rustDeclarations(source),
      Effect.map(Arr.filter(({ name }) => pipe(generated, Arr.contains(name)))),
      Effect.map(Arr.map(({ name, line }) => ({ path, line, name }))),
    );

export const copiesOf =
  (generated: readonly string[]) =>
  (files: readonly RustFile[]): Effect.Effect<readonly Copy[], RustFileFailed> =>
    pipe(Effect.forEach(files, copiesIn(generated), { concurrency: 1 }), Effect.map(Arr.flatten));
