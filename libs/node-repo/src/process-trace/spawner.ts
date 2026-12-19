import { flattenCommand } from "@effect/platform-node-shared/NodeChildProcessSpawner";
import {
  Array as Arr,
  Effect,
  Layer,
  Option,
  Path,
  Predicate,
  String as Str,
  Tracer,
  pipe,
} from "effect";
import { ChildProcessSpawner } from "effect/process";
import type { ChildProcess } from "effect/process";

import { withTraceparent } from "./environment.ts";

/** @hime5 node-repo.process-trace.flag-prefix */
const FLAG_PREFIX = "-";

/** @hime5 node-repo.process-trace.word-separator */
const WORD_SEPARATOR = " ";

/** @hime5 node-repo.process-trace.stage-separator */
const STAGE_SEPARATOR = " | ";

/** @hime5 node-repo.process-trace.span-plan */
interface SpanPlan {
  readonly name: string;
  readonly attributes: Readonly<Record<string, string | number>>;
}

type Spawner = ChildProcessSpawner.ChildProcessSpawner["Service"];

const isWord: Predicate.Predicate<string> = Predicate.not(Str.startsWith(FLAG_PREFIX));

const stageName = (path: Path.Path, stage: ChildProcess.StandardCommand): string =>
  pipe(
    Arr.head(stage.args),
    Option.filter(Predicate.isString),
    Option.filter(isWord),
    Option.map((word) => path.basename(word)),
    Option.toArray,
    Arr.prepend(path.basename(stage.command)),
    Arr.join(WORD_SEPARATOR),
  );

const spanPlan = (path: Path.Path, command: ChildProcess.Command): SpanPlan => {
  const { commands } = flattenCommand(command);
  const [first] = commands;
  return {
    name: pipe(
      commands,
      Arr.map((stage) => stageName(path, stage)),
      Arr.join(STAGE_SEPARATOR),
    ),
    attributes: {
      "process.executable.name": path.basename(first.command),
      "process.command": first.command,
      "process.args_count": Arr.prepend(first.args, first.command).length,
    },
  };
};

const spawnInSpan = Effect.fnUntraced(function* spawnInSpan(
  spawner: Spawner,
  path: Path.Path,
  command: ChildProcess.Command,
) {
  const { name, attributes } = spanPlan(path, command);
  const span = yield* Effect.makeSpanScoped(name, { attributes });
  const handle = yield* spawner.spawn(withTraceparent(span)(command));
  yield* Effect.sync(() => {
    span.attribute("process.pid", handle.pid);
  });
  return ChildProcessSpawner.makeHandle({
    ...handle,
    exitCode: Effect.tap(handle.exitCode, (code) =>
      Effect.sync(() => {
        span.attribute("process.exit.code", code);
      }),
    ),
  });
});

const spawnTraced = Effect.fnUntraced(function* spawnTraced(
  spawner: Spawner,
  path: Path.Path,
  command: ChildProcess.Command,
) {
  const tracer = yield* Effect.tracer;
  if (tracer === Tracer.nativeTracer) {
    return yield* spawner.spawn(command);
  }
  return yield* spawnInSpan(spawner, path, command);
});

/**
 * @hime5 node-repo.process-trace.traced-spawner
 * @internal
 */
export const tracedSpawner = Layer.effect(
  ChildProcessSpawner.ChildProcessSpawner,
  Effect.gen(function* tracedSpawner() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const path = yield* Path.Path;
    return ChildProcessSpawner.make((command) => spawnTraced(spawner, path, command));
  }),
);
