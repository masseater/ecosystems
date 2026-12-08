import { layer as nodeServices } from "@effect/platform-node/NodeServices";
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
import { FetchHttpClient, HttpClient, HttpClientRequest } from "effect/http";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import type { TestProject } from "vite-plus/test/node";

import { FORWARD_KEY, SEMCONV_KEY, SEMCONV_LEVELS } from "#/semconv/index.ts";
import type { ResolvedSemconv, SemconvLevel } from "#/semconv/index.ts";

const taggedError = Schema.TaggedError;

class SemconvCheckFailed extends taggedError<
  SemconvCheckFailed,
  { readonly brand: unique symbol }
>()("SemconvCheckFailed", { message: Schema.String }) {}

/** @hime5 workers-otel.vitest-otlp-semconv.advice-key Field of the Weaver live-check report that holds a list of advice. */
const ADVICE_KEY = "all_advice";

/** @hime5 workers-otel.vitest-otlp-semconv.ready-poll-millis Milliseconds between checks of the Weaver log for its listening addresses. */
const READY_POLL_MILLIS = 100;

/** @hime5 workers-otel.vitest-otlp-semconv.ready-timeout-seconds Seconds Weaver has to start listening before the check fails. */
const READY_TIMEOUT_SECONDS = 120;

/** @hime5 workers-otel.vitest-otlp-semconv.ready-poll Retry schedule for reading the Weaver addresses from its log. */
const READY_POLL = Schedule.spaced(Duration.millis(READY_POLL_MILLIS));

/** @hime5 workers-otel.vitest-otlp-semconv.ready-timeout Time limit for Weaver to report its addresses. */
const READY_TIMEOUT = Duration.seconds(READY_TIMEOUT_SECONDS);

/** @hime5 workers-otel.vitest-otlp-semconv.report-indent Separator that puts each failing finding on its own indented line of the error message. */
const REPORT_INDENT = "\n  ";

/** @hime5 workers-otel.vitest-otlp-semconv.grpc-listener Weaver log line giving the address of its OTLP gRPC receiver. */
const GRPC_LISTENER = /OTLP gRPC listener started on (?<address>[\d.]+:\d+)/v;

/** @hime5 workers-otel.vitest-otlp-semconv.admin Weaver log line giving the base URL of its admin endpoints. */
const ADMIN = /POST to (?<admin>http:\/\/[\d.]+:\d+)\/stop/v;

interface Weaver {
  readonly grpc: string;
  readonly admin: string;
}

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

const grpcOf = (log: string): Option.Option<string> =>
  pipe(
    log,
    String.match(GRPC_LISTENER),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap((groups) => Option.fromNullishOr(groups["address"])),
    Option.map((address) => `http://${address}`),
  );

const adminOf = (log: string): Option.Option<string> =>
  pipe(
    log,
    String.match(ADMIN),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap((groups) => Option.fromNullishOr(groups["admin"])),
  );

const addressOf = (log: string): Option.Option<Weaver> =>
  Option.all({ grpc: grpcOf(log), admin: adminOf(log) });

const liveCheck = (semconv: ResolvedSemconv): ChildProcess.Command =>
  ChildProcess.make(semconv.weaver, [
    "registry",
    "live-check",
    "--registry",
    semconv.registry,
    "--input-source",
    "otlp",
    "--otlp-grpc-port",
    "0",
    "--otlp-http-port",
    "0",
    "--admin-port",
    "0",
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
  Scope.Scope | ChildProcessSpawner.ChildProcessSpawner
> =>
  Effect.gen(function* weaverStart() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const handle = yield* spawner.spawn(liveCheck(semconv)).pipe(Effect.mapError(checkFailed));
    const log = MutableRef.make("");
    yield* handle.stderr.pipe(
      Stream.decodeText,
      Stream.runForEach((text) => Effect.sync(() => MutableRef.update(log, String.concat(text)))),
      Effect.forkScoped,
    );
    return yield* Effect.sync(() => log.pipe(MutableRef.get, addressOf)).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.retry(READY_POLL),
      Effect.timeout(READY_TIMEOUT),
      Effect.mapError(() => checkFailed(`weaver did not start:\n${MutableRef.get(log)}`)),
    );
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

/** @hime5 workers-otel.vitest-otlp-semconv.runtime Runtime with Node services and a fetch HTTP client that the Vitest global setup runs its effects on. */
const runtime = ManagedRuntime.make(Layer.mergeAll(nodeServices, FetchHttpClient.layer));

type Teardown = () => Promise<void>;

const noTeardown: Teardown = () => runtime.runPromise(Effect.void);

const checkedRun = (
  project: TestProject,
  semconv: ResolvedSemconv,
): Effect.Effect<Teardown, SemconvCheckFailed, ChildProcessSpawner.ChildProcessSpawner> => {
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
