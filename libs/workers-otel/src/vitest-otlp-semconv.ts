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

import { FORWARD_KEY, SEMCONV_KEY } from "#/semconv/index.ts";
import type { ResolvedSemconv, SemconvLevel } from "#/semconv/index.ts";

/** Schema constructor for the tagged error raised when the semantic convention check fails. */
const taggedError = Schema.TaggedError;

class SemconvCheckFailed extends taggedError<
  SemconvCheckFailed,
  { readonly brand: unique symbol }
>()("SemconvCheckFailed", { message: Schema.String }) {}

/**
 * Weaver advice levels in increasing severity, used to compare a finding with the configured
 * failure level.
 * @hime5 workers-otel.vitest-otlp-semconv.levels
 */
const LEVELS: readonly SemconvLevel[] = ["information", "improvement", "violation"];

/**
 * Field of the Weaver live-check report that holds a list of advice.
 * @hime5 workers-otel.vitest-otlp-semconv.advice-key
 */
const ADVICE_KEY = "all_advice";

/**
 * Milliseconds between checks of the Weaver log for its listening addresses.
 * @hime5 workers-otel.vitest-otlp-semconv.ready-poll-millis
 */
const READY_POLL_MILLIS = 100;

/**
 * Seconds Weaver has to start listening before the check fails.
 * @hime5 workers-otel.vitest-otlp-semconv.ready-timeout-seconds
 */
const READY_TIMEOUT_SECONDS = 120;

/**
 * Retry schedule for reading the Weaver addresses from its log.
 * @hime5 workers-otel.vitest-otlp-semconv.ready-poll
 */
const READY_POLL = Schedule.spaced(Duration.millis(READY_POLL_MILLIS));

/**
 * Time limit for Weaver to report its addresses.
 * @hime5 workers-otel.vitest-otlp-semconv.ready-timeout
 */
const READY_TIMEOUT = Duration.seconds(READY_TIMEOUT_SECONDS);

/**
 * Separator that puts each failing finding on its own indented line of the error message.
 * @hime5 workers-otel.vitest-otlp-semconv.report-indent
 */
const REPORT_INDENT = "\n  ";

/**
 * Weaver log line giving the address of its OTLP gRPC receiver.
 * @hime5 workers-otel.vitest-otlp-semconv.grpc-listener
 */
const GRPC_LISTENER = /OTLP gRPC listener started on (?<address>[\d.]+:\d+)/v;

/**
 * Weaver log line giving the base URL of its admin endpoints.
 * @hime5 workers-otel.vitest-otlp-semconv.admin
 */
const ADMIN = /POST to (?<admin>http:\/\/[\d.]+:\d+)\/stop/v;

/** Addresses of a running Weaver live check: where telemetry is sent and where it is controlled. */
interface Weaver {
  readonly grpc: string;
  readonly admin: string;
}

/** One piece of advice in the Weaver report, with its level, message and the signal it concerns. */
const Advice = Schema.Struct({
  id: Schema.String,
  level: Schema.Literals(LEVELS),
  message: Schema.String,
  signal_name: Schema.NullOr(Schema.String),
});

/** Decoded Weaver advice. */
type Finding = typeof Advice.Type;

/** Decodes an advice entry of the report, giving nothing for an entry of another shape. */
const decodeAdvice = Schema.decodeUnknownOption(Advice);

/** Wraps any cause into the semantic convention check failure. */
const checkFailed = (cause: unknown): SemconvCheckFailed =>
  SemconvCheckFailed.make({ message: globalThis.String(cause) });

/** Narrows a JSON value to an array. */
const isList = (value: unknown): value is readonly unknown[] => Array.isArray(value);

/** Key and value pairs under a JSON array or object, used to walk the whole report. */
const childrenOf = (json: unknown): readonly (readonly [string, unknown])[] =>
  pipe(
    Option.liftPredicate(json, isList),
    Option.map(Array.map((child): readonly [string, unknown] => ["", child])),
    Option.orElse(() =>
      pipe(Option.liftPredicate(json, Predicate.isObject), Option.map(Record.toEntries)),
    ),
    Option.getOrElse(() => []),
  );

/** Recognizes the advice list under its report key. */
const isAdvice =
  (key: string) =>
  (value: unknown): value is readonly unknown[] =>
    key === ADVICE_KEY && isList(value);

/** Every advice entry anywhere in the Weaver report. */
const adviceIn = (json: unknown): readonly unknown[] =>
  pipe(
    childrenOf(json),
    Array.flatMap(([key, value]) =>
      Option.getOrElse(Option.liftPredicate(value, isAdvice(key)), () => adviceIn(value)),
    ),
  );

/** Tells whether a finding is as severe as the configured failure level or more. */
const atLeast =
  (failOn: SemconvLevel) =>
  (finding: Finding): boolean =>
    LEVELS.indexOf(finding.level) >= LEVELS.indexOf(failOn);

/** Parenthesized signal name appended to a finding description when the advice names one. */
const signalSuffix = (finding: Finding): string =>
  pipe(
    Option.fromNullishOr(finding.signal_name),
    Option.map((name) => ` (${name})`),
    Option.getOrElse(() => ""),
  );

/** One-line text of a finding with level, id, message and signal. */
const describeFinding = (finding: Finding): string =>
  `${finding.level} ${finding.id}: ${finding.message}${signalSuffix(finding)}`;

/** Descriptions of the findings in the report severe enough to fail the run. */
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

/** gRPC receiver address found in the Weaver log, if it has started. */
const grpcOf = (log: string): Option.Option<string> =>
  pipe(
    log,
    String.match(GRPC_LISTENER),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap((groups) => Option.fromNullishOr(groups["address"])),
    Option.map((address) => `http://${address}`),
  );

/** Admin URL found in the Weaver log, if it has started. */
const adminOf = (log: string): Option.Option<string> =>
  pipe(
    log,
    String.match(ADMIN),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap((groups) => Option.fromNullishOr(groups["admin"])),
  );

/** Both Weaver addresses, once the log shows each of them. */
const addressOf = (log: string): Option.Option<Weaver> =>
  Option.all({ grpc: grpcOf(log), admin: adminOf(log) });

/**
 * Weaver command that checks OTLP telemetry against the registry and serves a JSON report over
 * HTTP.
 */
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
    "--admin-port",
    "0",
    "--format",
    "json",
    "--output",
    "http",
  ]);

/**
 * Spawns Weaver and waits until its log shows both addresses, failing with the log when it does not
 * start in time.
 */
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

/** Stops Weaver, fetches its report and shuts it down. */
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

/** Fails with the listed findings when the report has any at or above the failure level. */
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

/**
 * Runtime with Node services and a fetch HTTP client that the Vitest global setup runs its effects
 * on.
 * @hime5 workers-otel.vitest-otlp-semconv.runtime
 */
const runtime = ManagedRuntime.make(Layer.mergeAll(nodeServices, FetchHttpClient.layer));

/** Function Vitest calls after all tests to finish the global setup. */
type Teardown = () => Promise<void>;

/** Teardown for projects that do not ask for a semantic convention check. */
const noTeardown: Teardown = () => runtime.runPromise(Effect.void);

/**
 * Starts Weaver, points the project's telemetry at it and returns a teardown that judges the
 * report.
 */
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

/** Semantic convention settings the project provided, if any. */
const semconvOf = (project: TestProject): Option.Option<ResolvedSemconv> =>
  Option.fromNullishOr(project.getProvidedContext()[SEMCONV_KEY]);

/**
 * Vitest global setup that runs the Weaver live check around the tests when the project asks for
 * it.
 */
export const setup = (project: TestProject): Promise<() => Promise<void>> =>
  runtime.runPromise(
    Option.match(semconvOf(project), {
      onNone: () => Effect.succeed(noTeardown),
      onSome: (semconv) => checkedRun(project, semconv),
    }),
  );
