import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import { MessagePort, workerData } from "node:worker_threads";

import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { Effect, FileSystem, Option, Schema, String as Str } from "effect";

import { read, reported } from "#/read-format/index.ts";
import type { Format } from "#/read-format/index.ts";

import { answered, askWorker } from "./ask-worker.ts";
import type { Answer } from "./ask-worker.ts";

/** @hime5 content-modules.import-in-node.hooks.file-protocol */
const FILE_PROTOCOL = "file:";

/** @hime5 content-modules.import-in-node.hooks.request */
const RequestSchema = Schema.Struct({ path: Schema.String });

/** @hime5 content-modules.import-in-node.hooks.worker-setting */
const WorkerSetting = Schema.Struct({
  module: Schema.String,
  name: Schema.String,
  port: Schema.instanceOf(MessagePort),
  signal: Schema.instanceOf(Int32Array),
});

const decodeRequest = Schema.decodeUnknownEffect(RequestSchema);

/** @hime5 content-modules.import-in-node.hooks.current-worker */
const workerSetting = Schema.decodeUnknownOption(WorkerSetting)(workerData);

const answerOf = Effect.fn(
  function* answerOf(format: Format, path: string) {
    const fileSystem = yield* FileSystem.FileSystem;
    const content = yield* fileSystem.readFileString(path);
    const { reading } = yield* read(format, { path, content });
    if ("code" in reading) {
      return reading.code;
    }
    return yield* reported({ path, content }, reading.issues);
  },
  Effect.match({
    onFailure: ({ message }): Answer => ({ failure: message }),
    onSuccess: (code): Answer => ({ code }),
  }),
  Effect.catchDefect((defect) => Effect.succeed({ failure: String(defect) })),
  Effect.provide([nodeFileSystem]),
);

const serve = Effect.fn(function* serve(
  format: Format,
  { port, signal }: typeof WorkerSetting.Type,
) {
  const services = yield* Effect.context();
  const answerLater = Effect.runForkWith(services);
  const answer = Effect.fn(function* answer(message: unknown) {
    const { path } = yield* decodeRequest(message);
    const given = yield* answerOf(format, path);
    yield* Effect.sync(() => {
      port.postMessage(given, []);
    });
    yield* answered(signal);
  });
  yield* Effect.sync(() => {
    port.on("message", (message: unknown) => {
      answerLater(answer(message).pipe(Effect.ignore));
    });
  });
});

const matches =
  (extension: string) =>
  (url: string): boolean =>
    Str.startsWith(FILE_PROTOCOL)(url) &&
    Str.endsWith(Str.toLowerCase(extension))(Str.toLowerCase(new URL(url).pathname));

const register = (format: Format, module: string): Effect.Effect<void> =>
  Effect.sync(() => {
    const isFormat = matches(format.extension);
    const answerTo = askWorker(format.name, module);
    registerHooks({
      load: (url, context, nextLoad) => {
        if (!isFormat(url)) {
          return nextLoad(url, context);
        }
        const answer = answerTo(fileURLToPath(url));
        if ("failure" in answer) {
          throw new Error(answer.failure);
        }
        return { format: "module", source: answer.code, shortCircuit: true };
      },
    });
  });

/** @internal */
export const registerFormat = (format: Format, module: string): Effect.Effect<void> =>
  Option.match(workerSetting, {
    onNone: () => register(format, module),
    onSome: (setting) => {
      if (setting.name === format.name) {
        return serve(format, setting);
      }
      return Effect.void;
    },
  });
