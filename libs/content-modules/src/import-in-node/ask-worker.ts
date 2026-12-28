import { MessageChannel, Worker, receiveMessageOnPort } from "node:worker_threads";
import type { MessagePort } from "node:worker_threads";

import { MutableRef, Option, Predicate, Schema, pipe } from "effect";

/** @hime5 content-modules.import-in-node.ask-worker.idle */
const IDLE = 0;

/** @hime5 content-modules.import-in-node.ask-worker.waiting */
const WAITING = 1;

/** @hime5 content-modules.import-in-node.ask-worker.gone */
const GONE = 2;

/** @hime5 content-modules.import-in-node.ask-worker.signal-slot */
const SIGNAL_SLOT = 0;

/** @hime5 content-modules.import-in-node.ask-worker.signal-bytes */
const SIGNAL_BYTES = Int32Array.BYTES_PER_ELEMENT;

/** @hime5 content-modules.import-in-node.ask-worker.format-source */
const FORMAT_SOURCE = `
import("node:worker_threads").then(({ workerData: { module, name, port, signal } }) => {
  process.on("uncaughtExceptionMonitor", (error) => {
    port.postMessage({ failure: "the format " + name + " failed while reading: " + String(error) });
  });
  const refuseUnlessServed = (failure) => {
    if (port.listenerCount("message") > 0) return;
    port.on("message", () => {
      port.postMessage({ failure });
      Atomics.store(signal, ${SIGNAL_SLOT.toString()}, ${IDLE.toString()});
      Atomics.notify(signal, ${SIGNAL_SLOT.toString()});
    });
  };
  return import(module).then(
    () => refuseUnlessServed(module + " does not register the format " + name),
    (error) => refuseUnlessServed(module + " cannot be loaded in a worker: " + String(error)),
  );
});
`;

/** @hime5 content-modules.import-in-node.ask-worker.watcher-source */
const WATCHER_SOURCE = `
import("node:worker_threads").then(({ workerData: { life, signal } }) => {
  life.on("close", () => {
    Atomics.store(signal, ${SIGNAL_SLOT.toString()}, ${GONE.toString()});
    Atomics.notify(signal, ${SIGNAL_SLOT.toString()});
  });
  life.ref();
});
`;

/** @hime5 content-modules.import-in-node.ask-worker.answer */
const AnswerSchema = Schema.Union([
  Schema.Struct({ code: Schema.String }),
  Schema.Struct({ failure: Schema.String }),
]);

/** @internal */
export type Answer = typeof AnswerSchema.Type;

const decodeAnswer = Schema.decodeUnknownOption(AnswerSchema);

/** @hime5 content-modules.import-in-node.ask-worker.running */
type Running = Readonly<{ own: MessagePort; signal: Int32Array }>;

/** @internal */
export const answered = (signal: Int32Array): void => {
  Atomics.store(signal, SIGNAL_SLOT, IDLE);
  Atomics.notify(signal, SIGNAL_SLOT);
};

const received = (port: MessagePort): Option.Option<Answer> =>
  pipe(
    Option.fromUndefinedOr(receiveMessageOnPort(port)),
    Option.flatMap(({ message }) => decodeAnswer(message)),
  );

const started = (name: string, module: string): Running => {
  const requests = new MessageChannel();
  const life = new MessageChannel();
  const signal = new Int32Array(new SharedArrayBuffer(SIGNAL_BYTES));
  const reader = new Worker(FORMAT_SOURCE, {
    eval: true,
    workerData: { module, name, port: requests.port2, life: life.port1, signal },
    transferList: [requests.port2, life.port1],
  });
  const watcher = new Worker(WATCHER_SOURCE, {
    eval: true,
    env: {},
    execArgv: [],
    workerData: { life: life.port2, signal },
    transferList: [life.port2],
  });
  reader.on("error", (error) => {
    process.stderr.write(`${name}: ${String(error)}\n`);
  });
  reader.unref();
  watcher.unref();
  requests.port1.unref();
  return { own: requests.port1, signal };
};

const isTaken = ({ signal }: Running): boolean =>
  Atomics.compareExchange(signal, SIGNAL_SLOT, IDLE, WAITING) === IDLE;

const answerOf = (name: string, { own, signal }: Running, path: string): Answer => {
  own.postMessage({ path }, []);
  Atomics.wait(signal, SIGNAL_SLOT, WAITING);
  return pipe(
    received(own),
    Option.getOrElse((): Answer => ({
      failure: `the worker of the format ${name} ended before it answered`,
    })),
  );
};

/** @internal */
export const askWorker = (name: string, module: string): ((path: string) => string) => {
  const running = MutableRef.make(started(name, module));
  return (path) => {
    if (!isTaken(running.current)) {
      running.current = started(name, module);
      isTaken(running.current);
    }
    const answer = answerOf(name, running.current, path);
    if (Predicate.hasProperty(answer, "failure")) {
      throw new Error(answer.failure);
    }
    return answer.code;
  };
};
