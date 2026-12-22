import { reportFindings } from "@r_masseater/node-repo/findings";
import { Array as Arr, Effect, FileSystem, Path, pipe } from "effect";
import type { PlatformError } from "effect";
import { Command, Flag } from "effect/cli";

import type { Output } from "#/generated-file/index.ts";

/** @hime5 tarquelo.generates.files */
type Files = FileSystem.FileSystem | Path.Path;

type Failure<Refused> =
  | Effect.Error<ReturnType<typeof reportFindings>>
  | PlatformError.PlatformError
  | Refused;

/** @hime5 tarquelo.generates.nothing */
const NOTHING = "";

const headerOf = (name: string): string =>
  `// @generated from Effect Schema by ${name}. Do not edit.`;

const fileOf = (url: URL): Effect.Effect<string, never, Path.Path> =>
  Path.Path.pipe(Effect.flatMap((path) => Effect.orDie(path.fromFileUrl(url))));

const write = Effect.fn(function* write<Refused>(
  header: string,
  { output, generated }: Output<Refused>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = yield* fileOf(output);
  const { source } = yield* generated(header);
  yield* fileSystem.makeDirectory(path.dirname(file), { recursive: true });
  yield* fileSystem.writeFileString(file, source);
});

const inspect = Effect.fn(function* inspect<Refused>(
  header: string,
  { output, generated }: Output<Refused>,
) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const file = yield* fileOf(output);
  const { source, copies } = yield* generated(header);
  const written = yield* fileSystem
    .readFileString(file)
    .pipe(Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(NOTHING)));
  if (written !== source) {
    return [
      {
        rule: "stale-output",
        file: path.relative(path.resolve("."), file),
        message: "This is not what the schemas generate. Run the same command without --check.",
      },
    ];
  }
  const found = yield* copies(file);
  return pipe(
    found,
    Arr.map((finding) => ({
      ...finding,
      file: path.relative(path.resolve("."), finding.file),
    })),
  );
});

/** @stability experimental */
export const generates = <const Name extends string, Refused>(
  name: Name,
  outputs: readonly Output<Refused>[],
): Command.Command<Name, { readonly check: boolean }, object, Failure<Refused>, Files> => {
  const header = headerOf(name);
  return Command.make(
    name,
    { check: Flag.Boolean("check").pipe(Flag.withDefault(false)) },
    ({ check }) =>
      Effect.gen(function* generate() {
        if (!check) {
          return yield* Effect.forEach(outputs, (output) => write(header, output), {
            concurrency: 1,
            discard: true,
          });
        }
        const found = yield* Effect.forEach(outputs, (output) => inspect(header, output), {
          concurrency: 1,
        });
        return yield* reportFindings({ findings: Arr.flatten(found), files: outputs.length });
      }),
  );
};
