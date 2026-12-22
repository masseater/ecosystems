import { registerHooks } from "node:module";
import { fileURLToPath } from "node:url";
import {
  MessageChannel,
  MessagePort,
  Worker,
  receiveMessageOnPort,
  workerData,
} from "node:worker_threads";

import {
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Predicate,
  Schema,
  String as Str,
  pipe,
} from "effect";

import type { contentImport } from "#/import-content/index.ts";
import { nodeServicesLayer as nodeServices } from "#/node-services.ts";

type ContentImport = Parameters<typeof contentImport>[0];

/** @hime5 node-repo.register-content-import.hooks.waiting */
const WAITING = 0;

/** @hime5 node-repo.register-content-import.hooks.answered */
const ANSWERED = 1;

/** @hime5 node-repo.register-content-import.hooks.signal-slot */
const SIGNAL_SLOT = 0;

/** @hime5 node-repo.register-content-import.hooks.signal-bytes */
const SIGNAL_BYTES = Int32Array.BYTES_PER_ELEMENT;

/** @hime5 node-repo.register-content-import.hooks.file-protocol */
const FILE_PROTOCOL = "file:";

/** @hime5 node-repo.register-content-import.hooks.worker-source */
const WORKER_SOURCE = `import("node:worker_threads")
  .then(({ workerData }) => import(workerData.hooks))
  .then((hooks) => hooks.serveContent());`;

/** @hime5 node-repo.register-content-import.hooks.content-request */
const ContentRequestSchema = Schema.Struct({
  id: Schema.String,
  signal: Schema.instanceOf(Int32Array),
});

/** @hime5 node-repo.register-content-import.hooks.loaded */
const LoadedAnswer = Schema.Struct({ code: Schema.String });

/** @hime5 node-repo.register-content-import.hooks.failed */
const FailedAnswer = Schema.Struct({ failure: Schema.String });

/** @hime5 node-repo.register-content-import.hooks.answer */
const ContentAnswerSchema = Schema.Union([LoadedAnswer, FailedAnswer]);

type ContentRequest = typeof ContentRequestSchema.Type;

type ContentAnswer = typeof ContentAnswerSchema.Type;

/** @hime5 node-repo.register-content-import.hooks.content */
const ContentSchema = Schema.declare(
  (value: unknown): value is ContentImport =>
    Predicate.hasProperty(value, "load") && Predicate.isFunction(value.load),
);

/** @hime5 node-repo.register-content-import.hooks.worker-setting */
const WorkerSetting = Schema.Struct({
  module: Schema.String,
  port: Schema.instanceOf(MessagePort),
});

/** @hime5 node-repo.register-content-import.hooks.content-module */
const ContentModule = Schema.Struct({ content: ContentSchema });

const decodeRequest = Schema.decodeUnknownOption(ContentRequestSchema);

const decodeAnswer = Schema.decodeUnknownOption(ContentAnswerSchema);

/** @hime5 node-repo.register-content-import.hooks.current-worker */
const workerSetting = Schema.decodeUnknownOption(WorkerSetting)(workerData);

/** @hime5 node-repo.register-content-import.hooks.runtime */
const runtime = ManagedRuntime.make(nodeServices);

const answerOf = (
  content: ContentImport,
  id: string,
): Effect.Effect<ContentAnswer, never, FileSystem.FileSystem> =>
  Effect.gen(function* loadInWorker() {
    const fileSystem = yield* FileSystem.FileSystem;
    const text = yield* fileSystem.readFileString(id);
    return yield* content.load({
      id,
      content: text,
      read: (path) => fileSystem.readFileString(path),
    });
  }).pipe(
    Effect.map(({ code }): ContentAnswer => ({ code })),
    Effect.catchCause((cause) => Effect.succeed<ContentAnswer>({ failure: String(cause) })),
  );

const answered =
  (port: MessagePort, request: ContentRequest) =>
  (answer: ContentAnswer): void => {
    port.postMessage(answer, []);
    Atomics.store(request.signal, SIGNAL_SLOT, ANSWERED);
    Atomics.notify(request.signal, SIGNAL_SLOT);
  };

const servedRequest =
  (content: ContentImport, port: MessagePort) =>
  (request: ContentRequest): Effect.Effect<void, never, FileSystem.FileSystem> =>
    answerOf(content, request.id).pipe(Effect.map(answered(port, request)));

const servedFrom = (content: ContentImport, port: MessagePort): void => {
  const serve = servedRequest(content, port);
  port.on("message", (message: unknown) => {
    pipe(
      decodeRequest(message),
      Option.map((request) => runtime.runFork(serve(request))),
    );
  });
};

const imported = (module: string): Effect.Effect<unknown> => Effect.promise(() => import(module));

const serving = (module: string, port: MessagePort): Effect.Effect<void, Schema.SchemaError> =>
  imported(module).pipe(
    Effect.flatMap(Schema.decodeUnknownEffect(ContentModule)),
    Effect.flatMap(({ content }) =>
      Effect.sync(() => {
        servedFrom(content, port);
      }),
    ),
  );

/** @internal */
export const serveContent = (): void => {
  if (Option.isNone(workerSetting)) {
    return;
  }
  const { module, port } = workerSetting.value;
  runtime.runFork(serving(module, port));
};

const answerFrom = (own: MessagePort): ContentAnswer =>
  pipe(
    Option.fromUndefinedOr(receiveMessageOnPort(own)),
    Option.flatMap(({ message }) => decodeAnswer(message)),
    Option.getOrElse((): ContentAnswer => ({ failure: "the loader did not answer" })),
  );

const loaderOf = (module: string): ((id: string) => string) => {
  const { port1: own, port2: theirs } = new MessageChannel();
  const worker = new Worker(WORKER_SOURCE, {
    eval: true,
    workerData: { hooks: import.meta.url, module, port: theirs },
    transferList: [theirs],
  });
  worker.unref();
  own.unref();
  return (id) => {
    const signal = new Int32Array(new SharedArrayBuffer(SIGNAL_BYTES));
    own.postMessage({ id, signal }, []);
    Atomics.wait(signal, SIGNAL_SLOT, WAITING);
    const answer = answerFrom(own);
    if (Predicate.hasProperty(answer, "failure")) {
      throw new Error(`${id}: ${answer.failure}`);
    }
    return answer.code;
  };
};

const matches =
  (extension: string) =>
  (url: string): boolean =>
    Str.startsWith(FILE_PROTOCOL)(url) &&
    Str.endsWith(Str.toLowerCase(extension))(Str.toLowerCase(new URL(url).pathname));

export const registerContentImport = (content: ContentImport, module: string): void => {
  if (Option.isSome(workerSetting)) {
    return;
  }
  const isContent = matches(content.extension);
  const loaded = loaderOf(module);
  registerHooks({
    load: (url, context, nextLoad) => {
      if (!isContent(url)) {
        return nextLoad(url, context);
      }
      return { format: "module", source: loaded(fileURLToPath(url)), shortCircuit: true };
    },
  });
};
