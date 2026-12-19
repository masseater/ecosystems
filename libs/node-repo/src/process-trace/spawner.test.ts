import { layer as nodeChildProcessSpawner } from "@effect/platform-node-shared/NodeChildProcessSpawner";
import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, ConfigProvider, Effect, Layer, Option, Record, Tracer, pipe } from "effect";
import type { Cause } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

import { tracedSpawner, withEnvironmentParent } from "./index.ts";

/** @hime5 node-repo.test.process-trace.trace-id */
const TRACE_ID = "11111111111111111111111111111111";

/** @hime5 node-repo.test.process-trace.span-id */
const SPAN_ID = "2222222222222222";

/** @hime5 node-repo.test.process-trace.inherited */
const INHERITED = `00-${TRACE_ID}-${SPAN_ID}-01`;

/** @hime5 node-repo.test.process-trace.not-sampled */
const NOT_SAMPLED = `00-${TRACE_ID}-${SPAN_ID}-00`;

/** @hime5 node-repo.test.process-trace.print-environment */
const PRINT_ENVIRONMENT =
  "process.stdout.write(String(process.env.TRACEPARENT) + '|' + typeof process.env.PATH)";

/** @hime5 node-repo.test.process-trace.print-traceparent */
const PRINT_TRACEPARENT = "process.stdout.write(String(process.env.TRACEPARENT))";

/** @hime5 node-repo.test.process-trace.append-traceparent */
const APPEND_TRACEPARENT =
  "let s='';process.stdin.on('data',(d)=>{s+=d}).on('end',()=>process.stdout.write(s+'|'+process.env.TRACEPARENT))";

/** @hime5 node-repo.test.process-trace.args-count */
const ARGS_COUNT = 3;

/** @hime5 node-repo.test.process-trace.exit-code */
const EXIT_CODE = 3;

/** @hime5 node-repo.test.process-trace.services */
const services = Layer.provideMerge(
  tracedSpawner.pipe(Layer.provide(nodeChildProcessSpawner)),
  Layer.mergeAll(nodeFileSystem, nodePath),
);

/** @hime5 node-repo.test.process-trace.recording */
interface Recording {
  readonly spans: readonly Tracer.NativeSpan[];
  readonly tracer: Tracer.Tracer;
}

const recording = (): Recording => {
  const spans: Tracer.NativeSpan[] = [];
  const tracer = Tracer.make({
    span: (options) => {
      const span = new Tracer.NativeSpan(options);
      spans.push(span);
      return span;
    },
  });
  return { spans, tracer };
};

const traceparentOf = (span: Tracer.NativeSpan): string => `00-${span.traceId}-${span.spanId}-01`;

const nameOf = (span: Tracer.NativeSpan): string => span.name;

const attributesOf = (span: Tracer.NativeSpan): Readonly<Record<string, unknown>> =>
  Record.fromEntries(span.attributes);

const pidTypeOf = (span: Tracer.NativeSpan): string => typeof span.attributes.get("process.pid");

const exitCodeOf = (span: Tracer.NativeSpan): unknown => span.attributes.get("process.exit.code");

const printing = (script: string): ChildProcess.StandardCommand =>
  ChildProcess.make("node", ["-e", script], {
    env: { TRACEPARENT: INHERITED },
    extendEnv: true,
  });

/** @hime5 node-repo.test.process-trace.hands-traceparent */
const handsTraceparent = Effect.gen(function* handsTraceparent() {
  const { spans, tracer } = recording();
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner
    .string(printing(PRINT_ENVIRONMENT))
    .pipe(Effect.provideService(Tracer.Tracer, tracer));

  expect(pipe(spans, Arr.map(nameOf))).toStrictEqual(["node"]);
  expect(pipe(spans, Arr.map(attributesOf))).toMatchObject([
    {
      "process.executable.name": "node",
      "process.command": "node",
      "process.args_count": ARGS_COUNT,
    },
  ]);
  expect(pipe(spans, Arr.map(pidTypeOf))).toStrictEqual(["number"]);
  expect(output).toBe(`${pipe(spans, Arr.map(traceparentOf), Arr.join(""))}|string`);
});

/** @hime5 node-repo.test.process-trace.keeps-untraced */
const keepsUntraced = Effect.gen(function* keepsUntraced() {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const output = yield* spawner.string(printing(PRINT_ENVIRONMENT));

  expect(output).toBe(`${INHERITED}|string`);
});

/** @hime5 node-repo.test.process-trace.records-exit-code */
const recordsExitCode = Effect.gen(function* recordsExitCode() {
  const { spans, tracer } = recording();
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const code = yield* spawner
    .exitCode(ChildProcess.make("node", ["-e", `process.exit(${EXIT_CODE})`]))
    .pipe(Effect.provideService(Tracer.Tracer, tracer));

  expect(code).toBe(EXIT_CODE);
  expect(pipe(spans, Arr.map(exitCodeOf))).toStrictEqual([EXIT_CODE]);
});

/** @hime5 node-repo.test.process-trace.traces-pipelines */
const tracesPipelines = Effect.gen(function* tracesPipelines() {
  const { spans, tracer } = recording();
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const pipeline = ChildProcess.pipeTo(
    printing(PRINT_TRACEPARENT),
    ChildProcess.make("node", ["-e", APPEND_TRACEPARENT]),
  );
  const output = yield* spawner.string(pipeline).pipe(Effect.provideService(Tracer.Tracer, tracer));
  const traceparent = pipe(spans, Arr.map(traceparentOf));

  expect(pipe(spans, Arr.map(nameOf))).toStrictEqual(["node | node"]);
  expect(output).toBe(pipe(traceparent, Arr.appendAll(traceparent), Arr.join("|")));
});

const idsOf = (parent: Tracer.AnySpan): readonly string[] => [parent.traceId, parent.spanId];

const parentUnder = (
  env: Readonly<Record<string, string>>,
): Effect.Effect<Option.Option<readonly string[]>, Cause.NoSuchElementError> =>
  Effect.currentSpan.pipe(
    Effect.withSpan("inside"),
    withEnvironmentParent,
    Effect.provideService(ConfigProvider.ConfigProvider, ConfigProvider.fromEnv({ env })),
    Effect.map((span) => pipe(span.parent, Option.map(idsOf))),
  );

/** @hime5 node-repo.test.process-trace.reads-parent */
const readsParent = Effect.gen(function* readsParent() {
  const inherited = yield* parentUnder({ TRACEPARENT: INHERITED });
  const missing = yield* parentUnder({});
  const malformed = yield* parentUnder({ TRACEPARENT: "not a traceparent" });
  const notSampled = yield* parentUnder({ TRACEPARENT: NOT_SAMPLED });

  expect(inherited).toStrictEqual(Option.some([TRACE_ID, SPAN_ID]));
  expect(missing).toStrictEqual(Option.none());
  expect(malformed).toStrictEqual(Option.none());
  expect(notSampled).toStrictEqual(Option.none());
});

layer(services)("process spans", (it) => {
  it.effect(
    "records a span per process and hands the child its traceparent",
    () => handsTraceparent,
  );

  it.effect("leaves the command alone when no tracer backend is installed", () => keepsUntraced);

  it.effect("records the exit code once the caller waits for it", () => recordsExitCode);

  it.effect("traces a pipeline as one span shared by every stage", () => tracesPipelines);

  it.effect("takes the parent span from TRACEPARENT when the parent is sampled", () => readsParent);
});
