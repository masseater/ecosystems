import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import { runMainWith } from "@r_masseater/node-repo/node-main";
import {
  Console,
  Effect,
  FileSystem,
  Option,
  Schema,
  Array as Arr,
  String as Str,
  pipe,
} from "effect";
import { Argument, Command, Flag } from "effect/cli";
import type { PlatformError } from "effect/PlatformError";

import {
  AUTO,
  cutoffFor,
  DEFAULT_MODEL,
  PRODUCT_NAME,
  detect,
  openRouter,
  outcomeOf,
  readDocument,
  readersWith,
  removeRegions,
} from "#/index.ts";
import type { Detection } from "#/index.ts";
import pkg from "#package.json" with { type: "json" };

const encodeJson = Schema.encodeUnknownEffect(Schema.fromJsonString(Schema.Unknown));

/** @hime5 injection-bisect.injection-bisect-command.text-encoder Converts text given on the command line into bytes, so it goes through the same document reader as a file. */
const encoder = new TextEncoder();

type Region = Extract<Detection, Readonly<{ regions: unknown }>>["regions"][number];

const withTextOf =
  (input: string) =>
  (region: Region): Region & Readonly<{ text: string }> => ({
    ...region,
    text: Str.slice(region.start, region.end)(input),
  });

const reportOf = (detection: Detection, input: string): unknown => {
  if (detection.status === "clean") {
    return { ...detection, status: outcomeOf(detection) };
  }
  return {
    ...detection,
    regions: pipe(detection.regions, Arr.map(withTextOf(input))),
    cleaned: removeRegions({ text: input, regions: detection.regions }),
  };
};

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

/** @hime5 injection-bisect.injection-bisect-command.cache-directory Creates and returns the folder where document readers keep their downloaded workers. */
const cacheDirectory = Effect.gen(function* cache() {
  const directory = yield* cacheRootEffect([PRODUCT_NAME]);
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(directory, { recursive: true });
  return directory;
});

/** @hime5 injection-bisect.injection-bisect-command.command CLI that reads a document, detects prompt injections in it and prints the result as JSON. */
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
      const report = yield* encodeJson(reportOf(detection, input.text));
      yield* Console.log(report);
    }),
);

/** @hime5 injection-bisect.injection-bisect-command.program Runs the CLI against the process arguments, answering the version flag with the package version. */
const program = Command.run(command, { version: pkg.version });

export const runInjectionBisect = (): void => {
  runMainWith({ serviceName: PRODUCT_NAME, services: openRouter })(program);
};
