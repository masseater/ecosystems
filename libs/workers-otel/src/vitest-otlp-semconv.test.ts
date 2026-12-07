import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import type { PlatformError, Scope } from "effect";
import { Effect, ManagedRuntime, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { afterAll, expect, test } from "vite-plus/test";

/**
 * Node runtime that spawns the fixture test runs, disposed after all tests.
 * @hime5 workers-otel.test.vitest-otlp-semconv.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/**
 * Exit code of a fixture run whose telemetry conforms to the semantic conventions.
 * @hime5 workers-otel.test.vitest-otlp-semconv.success
 */
const SUCCESS = 0;

/**
 * Exit code of a fixture run that the semantic convention check fails.
 * @hime5 workers-otel.test.vitest-otlp-semconv.failure
 */
const FAILURE = 1;

/**
 * Time allowed for a nested Vitest run, which starts Weaver and can take minutes.
 * @hime5 workers-otel.test.vitest-otlp-semconv.fixture-timeout
 */
const FIXTURE_TIMEOUT_MILLIS = 180_000;

/** Exit code and combined output of one nested fixture test run. */
interface Run {
  readonly exitCode: number;
  readonly output: string;
}

/** Runs the semconv fixture suite filtered to one test and collects its exit code and output. */
const runFixture = (
  fixture: string,
): Effect.Effect<
  Run,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | Scope.Scope
> =>
  Effect.gen(function* fixtureRun() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const handle = yield* spawner.spawn(
      ChildProcess.make("vp", ["test", "run", "--root", "./semconv-fixture", "-t", fixture], {
        cwd: import.meta.dirname,
      }),
    );
    const output = yield* handle.all.pipe(Stream.decodeText, Stream.mkString);
    return { exitCode: yield* handle.exitCode, output };
  });

test(
  "telemetry that follows the semantic conventions passes the run",
  () =>
    Effect.gen(function* conforming() {
      const run = yield* runFixture("conforming");

      expect(run).toMatchObject({ exitCode: SUCCESS });
    }).pipe(Effect.scoped, services.runPromise),
  FIXTURE_TIMEOUT_MILLIS,
);

test(
  "a violation of the semantic conventions fails the run and names the finding",
  () =>
    Effect.gen(function* violating() {
      const run = yield* runFixture("violating");

      expect(run.exitCode).toBe(FAILURE);
      expect(run.output).toContain(
        "violation type_mismatch: Attribute 'http.response.status_code' has type 'string'",
      );
    }).pipe(Effect.scoped, services.runPromise),
  FIXTURE_TIMEOUT_MILLIS,
);
