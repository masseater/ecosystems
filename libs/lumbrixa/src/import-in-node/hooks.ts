import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import {
  MessageChannel,
  MessagePort,
  Worker,
  receiveMessageOnPort,
  workerData,
} from "node:worker_threads";

import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { Effect, FileSystem, Option, Predicate, Schema, String as Str, pipe } from "effect";

import { read, reported } from "#/read-format/index.ts";
import type { Format } from "#/read-format/index.ts";

/** @hime5 lumbrixa.import-in-node.hooks.waiting */
const WAITING = 0;

/** @hime5 lumbrixa.import-in-node.hooks.answered */
const ANSWERED = 1;

/** @hime5 lumbrixa.import-in-node.hooks.signal-slot */
const SIGNAL_SLOT = 0;

/** @hime5 lumbrixa.import-in-node.hooks.signal-bytes */
const SIGNAL_BYTES = Int32Array.BYTES_PER_ELEMENT;

/** @hime5 lumbrixa.import-in-node.hooks.file-protocol */
const FILE_PROTOCOL = "file:";

/** @hime5 lumbrixa.import-in-node.hooks.worker-source */
const WORKER_SOURCE = `
import("node:worker_threads").then(({ workerData: { module, name, port } }) => {
  const refuseUnlessServed = (failure) => {
    if (port.listenerCount("message") > 0) return;
    port.on("message", ({ signal }) => {
      port.postMessage({ failure });
      Atomics.store(signal, 0, 1);
      Atomics.notify(signal, 0);
    });
  };
  return import(module).then(
    () => refuseUnlessServed(module + " does not register the format " + name),
    (error) => refuseUnlessServed(module + " cannot be loaded in a worker: " + String(error)),
  );
});
`;

/** @hime5 lumbrixa.import-in-node.hooks.request */
const RequestSchema = Schema.Struct({
  path: Schema.String,
  signal: Schema.instanceOf(Int32Array),
});

/** @hime5 lumbrixa.import-in-node.hooks.answer */
const AnswerSchema = Schema.Union([
  Schema.Struct({ code: Schema.String }),
  Schema.Struct({ failure: Schema.String }),
]);

/** @hime5 lumbrixa.import-in-node.hooks.worker-setting */
const WorkerSetting = Schema.Struct({
  module: Schema.String,
  name: Schema.String,
  port: Schema.instanceOf(MessagePort),
});

type Request = typeof RequestSchema.Type;

type Answer = typeof AnswerSchema.Type;

const decodeRequest = Schema.decodeUnknownEffect(RequestSchema);

const decodeAnswer = Schema.decodeUnknownOption(AnswerSchema);

/** @hime5 lumbrixa.import-in-node.hooks.current-worker */
const workerSetting = Schema.decodeUnknownOption(WorkerSetting)(workerData);

const answerOf = (format: Format, path: string): Effect.Effect<Answer> =>
  Effect.gen(function* loadInWorker() {
    const fileSystem = yield* FileSystem.FileSystem;
    const content = yield* fileSystem.readFileString(path);
    const { reading } = yield* read(format, { path, content });
    if ("code" in reading) {
      return reading.code;
    }
    return yield* reported({ path, content }, reading.issues);
  }).pipe(
    Effect.match({
      onFailure: ({ message }): Answer => ({ failure: message }),
      onSuccess: (code): Answer => ({ code }),
    }),
    Effect.catchDefect((defect) => Effect.succeed({ failure: String(defect) })),
    Effect.provide([nodeFileSystem]),
  );

const serve = (format: Format, port: MessagePort): void => {
  const answered =
    ({ signal }: Request) =>
    (answer: Answer): void => {
      port.postMessage(answer, []);
      Atomics.store(signal, SIGNAL_SLOT, ANSWERED);
      Atomics.notify(signal, SIGNAL_SLOT);
    };
  port.on("message", (message: unknown) => {
    decodeRequest(message).pipe(
      Effect.flatMap((request) =>
        answerOf(format, request.path).pipe(Effect.map(answered(request))),
      ),
      Effect.ignore,
      Effect.runFork,
    );
  });
};

const answerFrom = (own: MessagePort): Answer =>
  pipe(
    Option.fromUndefinedOr(receiveMessageOnPort(own)),
    Option.flatMap(({ message }) => decodeAnswer(message)),
    Option.getOrElse((): Answer => ({ failure: "the format did not answer" })),
  );

const loaderOf = (name: string, module: string): ((path: string) => string) => {
  const { port1: own, port2: theirs } = new MessageChannel();
  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: { module, name, port: theirs },
    transferList: [theirs],
  });
  worker.unref();
  own.unref();
  return (path) => {
    const signal = new Int32Array(new SharedArrayBuffer(SIGNAL_BYTES));
    own.postMessage({ path, signal }, []);
    Atomics.wait(signal, SIGNAL_SLOT, WAITING);
    const answer = answerFrom(own);
    if (Predicate.hasProperty(answer, "failure")) {
      throw new Error(answer.failure);
    }
    return answer.code;
  };
};

const matches =
  (extension: string) =>
  (url: string): boolean =>
    Str.startsWith(FILE_PROTOCOL)(url) &&
    Str.endsWith(Str.toLowerCase(extension))(Str.toLowerCase(new URL(url).pathname));

const register = (format: Format, module: string): void => {
  const isFormat = matches(format.extension);
  const loaded = loaderOf(format.name, module);
  registerHooks({
    load: (url, context, nextLoad) => {
      if (!isFormat(url)) {
        return nextLoad(url, context);
      }
      return { format: "module", source: loaded(fileURLToPath(url)), shortCircuit: true };
    },
  });
};

/** @internal */
export const registerFormat = (format: Format, module: string): void => {
  Option.match(workerSetting, {
    onNone: () => {
      register(format, module);
    },
    onSome: ({ name, port }) => {
      if (name === format.name) {
        serve(format, port);
      }
    },
  });
};
