import type { reportFindings } from "@r_masseater/node-repo/findings";
import { Array as Arr, Effect, FileSystem, Path, String as Str, pipe } from "effect";
import type { PlatformError } from "effect";

import { rustDeclarations } from "./rust-declarations.ts";

type Finding = Parameters<typeof reportFindings>[0]["findings"][number];

/** @hime5 tarquelo.copies.rust-file */
const RUST_FILE = ".rs";

const siblingsOf = Effect.fn(function* siblingsOf(output: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const directory = path.dirname(output);
  const entries = yield* fileSystem.readDirectory(directory, { recursive: true });
  const siblings = pipe(
    entries,
    Arr.filter(Str.endsWith(RUST_FILE)),
    Arr.map((entry) => path.join(directory, entry)),
    Arr.filter((file) => file !== output),
  );
  return Arr.sort(siblings, Str.Order);
});

/** @internal */
export const copiesOf = (
  output: string,
  generated: readonly string[],
): Effect.Effect<
  readonly Finding[],
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path
> =>
  Effect.gen(function* copies() {
    const fileSystem = yield* FileSystem.FileSystem;
    const files = yield* siblingsOf(output);
    const found = yield* Effect.forEach(
      files,
      (file) =>
        fileSystem.readFileString(file).pipe(
          Effect.flatMap(rustDeclarations),
          Effect.map(Arr.filter(({ name }) => pipe(generated, Arr.contains(name)))),
          Effect.map(
            Arr.map(({ name, line }) => ({
              rule: "hand-written-copy",
              file,
              line,
              message: `${name} is generated. Import it from the generated file and declare it nowhere else.`,
            })),
          ),
        ),
      { concurrency: 1 },
    );
    return Arr.flatten(found);
  });
