import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import { runMainWith, setExitCode } from "@r_masseater/node-repo/node-main";
import { summaryOf } from "@r_masseater/vpa";
import { renderFindings } from "@r_masseater/vpa/run";
import {
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Array as Arr,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import type { PlatformError } from "effect/PlatformError";

import { findingsOf } from "#/detect-injection/index.ts";
import {
  AUTO,
  cutoffFor,
  DEFAULT_MODEL,
  PRODUCT_NAME,
  detect,
  openRouter,
  readDocument,
  readersWith,
} from "#/index.ts";
import pkg from "#package.json" with { type: "json" };

/** @hime5 injection-bisect.injection-bisect-command.text-encoder */
const encoder = new TextEncoder();

const bytesOf = (
  text: Option.Option<string>,
  file: Option.Option<string>,
): Effect.Effect<Uint8Array, PlatformError, FileSystem.FileSystem> =>
  Option.match(file, {
    onSome: (path) =>
      Effect.gen(function* read() {
        const fs = yield* FileSystem.FileSystem;
        return yield* fs.readFile(path);
      }),
    onNone: () => Effect.succeed(encoder.encode(Option.getOrElse(text, () => ""))),
  });

/** @hime5 injection-bisect.injection-bisect-command.cache-directory */
const cacheDirectory = Effect.gen(function* cache() {
  const directory = yield* cacheRootEffect([PRODUCT_NAME]);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(directory, { recursive: true });
  return directory;
});

/** @hime5 injection-bisect.injection-bisect-command.command */
const command = Command.make(
  PRODUCT_NAME,
  {
    text: Argument.String("text").pipe(Argument.optional),
    file: Flag.String("file").pipe(Flag.optional),
    format: Flag.String("format").pipe(Flag.withDefault(AUTO)),
    model: Flag.String("model").pipe(Flag.withDefault(DEFAULT_MODEL)),
    cutoff: Flag.Finite("cutoff").pipe(Flag.optional),
  },
  ({ text, file, format, model, cutoff }) =>
    Effect.gen(function* inspect() {
      const input = yield* readDocument({
        bytes: yield* bytesOf(text, file),
        format,
        name: Option.getOrElse(file, () => ""),
        readers: readersWith({ worker: { cachePath: yield* cacheDirectory } }),
      });
      const detection = yield* detect(input.text, {
        model,
        format: input.format,
        unreadable: input.unreadable,
        cutoff: Option.getOrElse(cutoff, () => cutoffFor(model)),
      });
      const findings = findingsOf(
        detection,
        input.text,
        Option.getOrElse(file, () => "text"),
      );
      const path = yield* Path.Path;
      const rendered = yield* renderFindings(path.resolve("."), findings);
      yield* Console.log(
        pipe(
          [rendered, summaryOf(PRODUCT_NAME, { findings })],
          Arr.filter(Str.isNonEmpty),
          Arr.join("\n\n"),
        ),
      );
      yield* setExitCode(Arr.isReadonlyArrayNonEmpty(findings));
    }),
);

/** @hime5 injection-bisect.injection-bisect-command.program */
const program = Command.run(command, { version: pkg.version });

export const runInjectionBisect = (): void => {
  runMainWith({ serviceName: PRODUCT_NAME, services: openRouter })(program);
};
