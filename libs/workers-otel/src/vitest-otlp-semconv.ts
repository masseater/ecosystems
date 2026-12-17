import { once } from "node:events";
import { createServer } from "node:net";
import type { Server } from "node:net";

import {
  NodeChildProcessSpawner,
  NodeFileSystem,
  NodePath,
  NodeStdio,
} from "@effect/platform-node-shared";
import type { Scope } from "effect";
import {
  Array,
  Duration,
  Effect,
  Exit,
  Layer,
  ManagedRuntime,
  MutableRef,
  Option,
  Predicate,
  Record,
  Schedule,
  Schema,
  Scope as Scopes,
  Stream,
  String,
  pipe,
} from "effect";
import { FetchHttpClient, HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { TestProject } from "vite-plus/test/node";

import { FORWARD_KEY, SEMCONV_KEY, SEMCONV_LEVELS } from "#/semconv/index.ts";
import type { ResolvedSemconv, SemconvLevel } from "#/semconv/index.ts";

const taggedError = Schema.TaggedError;

class SemconvCheckFailed extends taggedError<
  SemconvCheckFailed,
  { readonly brand: unique symbol }
>()("SemconvCheckFailed", { message: Schema.String }) {}

/** @hime5 workers-otel.vitest-otlp-semconv.advice-key */
const ADVICE_KEY = "all_advice";

/** @hime5 workers-otel.vitest-otlp-semconv.ready-poll-millis */
const READY_POLL_MILLIS = 100;

/** @hime5 workers-otel.vitest-otlp-semconv.ready-timeout-seconds */
const READY_TIMEOUT_SECONDS = 120;

/** @hime5 workers-otel.vitest-otlp-semconv.ready-poll */
const READY_POLL = Schedule.spaced(Duration.millis(READY_POLL_MILLIS));

/** @hime5 workers-otel.vitest-otlp-semconv.ready-timeout */
const READY_TIMEOUT = Duration.seconds(READY_TIMEOUT_SECONDS);

/** @hime5 workers-otel.vitest-otlp-semconv.report-indent */
const REPORT_INDENT = "\n  ";

/** @hime5 workers-otel.vitest-otlp-semconv.loopback */
const LOOPBACK = "127.0.0.1";

/** @hime5 workers-otel.vitest-otlp-semconv.any-port */
const ANY_PORT = 0;

/** @hime5 workers-otel.vitest-otlp-semconv.bound-address */
const BoundAddress = Schema.Struct({ port: Schema.Int });

/** @hime5 workers-otel.vitest-otlp-semconv.ports */
interface Ports {
  readonly grpc: number;
  readonly http: number;
  readonly admin: number;
}

/** @hime5 workers-otel.vitest-otlp-semconv.weaver */
interface Weaver {
  readonly grpc: string;
  readonly admin: string;
}

/** @hime5 workers-otel.vitest-otlp-semconv.advice */
const Advice = Schema.Struct({
  id: Schema.String,
  level: Schema.Literals(SEMCONV_LEVELS),
  message: Schema.String,
  signal_name: Schema.NullOr(Schema.String),
});

type Finding = typeof Advice.Type;

const decodeAdvice = Schema.decodeUnknownOption(Advice);

const checkFailed = (cause: unknown): SemconvCheckFailed =>
  SemconvCheckFailed.make({ message: globalThis.String(cause) });

const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

const childrenOf = (json: unknown): readonly (readonly [string, unknown])[] =>
  pipe(
    Option.liftPredicate(json, isList),
    Option.map(Array.map((child): readonly [string, unknown] => ["", child])),
    Option.orElse(() =>
      pipe(Option.liftPredicate(json, Predicate.isObject), Option.map(Record.toEntries)),
    ),
    Option.getOrElse(() => []),
  );

const isAdvice =
  (key: string) =>
  (value: unknown): value is readonly unknown[] =>
    key === ADVICE_KEY && isList(value);

const adviceIn = (json: unknown): readonly unknown[] =>
  pipe(
    childrenOf(json),
    Array.flatMap(([key, value]) =>
      Option.getOrElse(Option.liftPredicate(value, isAdvice(key)), () => adviceIn(value)),
    ),
  );

const atLeast =
  (failOn: SemconvLevel) =>
  (finding: Finding): boolean =>
    SEMCONV_LEVELS.indexOf(finding.level) >= SEMCONV_LEVELS.indexOf(failOn);

const signalSuffix = (finding: Finding): string =>
  pipe(
    Option.fromNullishOr(finding.signal_name),
    Option.map((name) => ` (${name})`),
    Option.getOrElse(() => ""),
  );

const describeFinding = (finding: Finding): string =>
  `${finding.level} ${finding.id}: ${finding.message}${signalSuffix(finding)}`;

const failingFindings =
  (failOn: SemconvLevel) =>
  (report: unknown): readonly string[] =>
    pipe(
      adviceIn(report),
      Array.map((advice) => decodeAdvice(advice)),
      Array.getSomes,
      Array.filter(atLeast(failOn)),
      Array.map(describeFinding),
      Array.dedupe,
    );

/** @hime5 workers-otel.vitest-otlp-semconv.listening */
const listening = Effect.gen(function* serverListen() {
  const server = createServer().listen(ANY_PORT, LOOPBACK);
  yield* Effect.tryPromise({ try: () => once(server, "listening"), catch: checkFailed });
  return server;
});

const closed = (server: Server): Effect.Effect<void> =>
  Effect.asVoid(
    Effect.promise(() => {
      const closing = once(server, "close");
      server.close();
      return closing;
    }),
  );

const freePort: Effect.Effect<number, SemconvCheckFailed, Scope.Scope> = Effect.acquireRelease(
  listening,
  closed,
).pipe(
  Effect.flatMap((server) => Schema.decodeUnknownEffect(BoundAddress)(server.address())),
  Effect.mapBoth({ onFailure: checkFailed, onSuccess: ({ port }) => port }),
);

/** @hime5 workers-otel.vitest-otlp-semconv.free-ports */
const freePorts: Effect.Effect<Ports, SemconvCheckFailed> = Effect.scoped(
  Effect.all({ grpc: freePort, http: freePort, admin: freePort }, { concurrency: "unbounded" }),
);

const urlOf = (port: number): string => `http://${LOOPBACK}:${port}`;

const liveCheck = (semconv: ResolvedSemconv, ports: Ports): ChildProcess.Command =>
  ChildProcess.make(semconv.weaver, [
    "registry",
    "live-check",
    "--registry",
    semconv.registry,
    "--input-source",
    "otlp",
    "--otlp-grpc-address",
    LOOPBACK,
    "--otlp-grpc-port",
    globalThis.String(ports.grpc),
    "--otlp-http-port",
    globalThis.String(ports.http),
    "--admin-port",
    globalThis.String(ports.admin),
    "--format",
    "json",
    "--output",
    "http",
  ]);

const startWeaver = (
  semconv: ResolvedSemconv,
): Effect.Effect<
  Weaver,
  SemconvCheckFailed,
  Scope.Scope | ChildProcessSpawner.ChildProcessSpawner | HttpClient.HttpClient
> =>
  Effect.gen(function* weaverStart() {
    const ports = yield* freePorts;
    const weaver: Weaver = { grpc: urlOf(ports.grpc), admin: urlOf(ports.admin) };
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const handle = yield* spawner
      .spawn(liveCheck(semconv, ports))
      .pipe(Effect.mapError(checkFailed));
    const log = MutableRef.make("");
    yield* handle.stderr.pipe(
      Stream.decodeText,
      Stream.runForEach((text) => Effect.sync(() => MutableRef.update(log, String.concat(text)))),
      Effect.forkScoped,
    );
    yield* HttpClient.get(`${weaver.admin}/health`).pipe(
      Effect.flatMap(HttpClientResponse.filterStatusOk),
      Effect.retry(READY_POLL),
      Effect.timeout(READY_TIMEOUT),
      Effect.mapError(() => checkFailed(`weaver did not start:\n${MutableRef.get(log)}`)),
    );
    return weaver;
  }).pipe(Effect.withSpan("vitest-otlp.semconv.start"));

const reportOf = (
  weaver: Weaver,
): Effect.Effect<unknown, SemconvCheckFailed, HttpClient.HttpClient> =>
  Effect.gen(function* weaverReport() {
    yield* HttpClient.execute(HttpClientRequest.post(`${weaver.admin}/stop`));
    const response = yield* HttpClient.execute(HttpClientRequest.get(`${weaver.admin}/report`));
    const body = yield* response.json;
    yield* HttpClient.execute(HttpClientRequest.post(`${weaver.admin}/shutdown`));
    return body;
  }).pipe(Effect.mapError(checkFailed), Effect.withSpan("vitest-otlp.semconv.report"));

const judge =
  (semconv: ResolvedSemconv) =>
  (report: unknown): Effect.Effect<void, SemconvCheckFailed> =>
    Array.match(failingFindings(semconv.failOn)(report), {
      onEmpty: () => Effect.void,
      onNonEmpty: (findings) =>
        Effect.fail(
          checkFailed(
            Array.join(
              ["Telemetry does not follow the semantic conventions:", ...findings],
              REPORT_INDENT,
            ),
          ),
        ),
    });

/** @hime5 workers-otel.vitest-otlp-semconv.node-services */
const nodeServices = Layer.provideMerge(
  NodeChildProcessSpawner.layer,
  Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, NodeStdio.layer),
);

/** @hime5 workers-otel.vitest-otlp-semconv.runtime */
const runtime = ManagedRuntime.make(Layer.mergeAll(nodeServices, FetchHttpClient.layer));

/** @hime5 workers-otel.vitest-otlp-semconv.teardown */
type Teardown = () => Promise<void>;

const noTeardown: Teardown = () => runtime.runPromise(Effect.void);

const checkedRun = (
  project: TestProject,
  semconv: ResolvedSemconv,
): Effect.Effect<
  Teardown,
  SemconvCheckFailed,
  ChildProcessSpawner.ChildProcessSpawner | HttpClient.HttpClient
> => {
  const scope = Scopes.makeUnsafe();
  const finish = (weaver: Weaver): Effect.Effect<void, SemconvCheckFailed, HttpClient.HttpClient> =>
    reportOf(weaver).pipe(
      Effect.flatMap(judge(semconv)),
      Effect.ensuring(Scopes.close(scope, Exit.void)),
    );
  return startWeaver(semconv).pipe(
    Effect.tap((weaver) =>
      Effect.sync(() => {
        project.provide(FORWARD_KEY, [weaver.grpc]);
      }),
    ),
    Effect.map(
      (weaver): Teardown =>
        () =>
          runtime.runPromise(finish(weaver)),
    ),
    Scopes.provide(scope),
  );
};

const semconvOf = (project: TestProject): Option.Option<ResolvedSemconv> =>
  Option.fromNullishOr(project.getProvidedContext()[SEMCONV_KEY]);

export const setup = (project: TestProject): Promise<() => Promise<void>> =>
  runtime.runPromise(
    Option.match(semconvOf(project), {
      onNone: () => Effect.succeed(noTeardown),
      onSome: (semconv) => checkedRun(project, semconv),
    }),
  );
