import { fileURLToPath } from "node:url";

import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, ManagedRuntime, Path, Stream } from "effect";
import type { PlatformError, Scope } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { afterAll, expect, test } from "vite-plus/test";

import { setup } from "./vitest-otlp-semconv.ts";

/** @hime5 workers-otel.test.vitest-otlp-semconv.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 workers-otel.test.vitest-otlp-semconv.success */
const SUCCESS = 0;

/** @hime5 workers-otel.test.vitest-otlp-semconv.failure */
const FAILURE = 1;

/** @hime5 workers-otel.test.vitest-otlp-semconv.fixture-timeout */
const FIXTURE_TIMEOUT_MILLIS = 180_000;

const resolveModule = (specifier: string): string => fileURLToPath(import.meta.resolve(specifier));

/** @hime5 workers-otel.test.vitest-otlp-semconv.vite-config */
const VITE_CONFIG_SOURCE = `import { otlp } from "${resolveModule("@r_masseater/workers-otel/vitest-otlp")}";
import { defineConfig } from "${resolveModule("vite-plus")}";

export default defineConfig({
  plugins: [otlp({ semconv: true })],
  test: { include: ["semconv.test.ts"] },
});
`;

/** @hime5 workers-otel.test.vitest-otlp-semconv.test-source */
const SEMCONV_TEST_SOURCE = `import { waitForSpans } from "${resolveModule("@r_masseater/workers-otel/vitest-otlp")}";
import { Effect, Layer, ManagedRuntime } from "${resolveModule("effect")}";
import { FetchHttpClient } from "${resolveModule("effect/http")}";
import { Otlp, OtlpSerialization } from "${resolveModule("effect/observability")}";
import { test } from "vite-plus/test";

const SPAN_NAME = "work";
const HTTP_OK = 200;

const telemetry = Otlp.layerFromConfig({ resource: { serviceName: "semconv-fixture" } }).pipe(
  Layer.provide(OtlpSerialization.layerJson),
  Layer.provide(FetchHttpClient.layer),
);

const expectSpanExported = (attributes: Readonly<Record<string, unknown>>): Promise<void> =>
  Effect.gen(function* spanExport() {
    const runtime = ManagedRuntime.make(telemetry);
    const context = yield* runtime.contextEffect;
    yield* Effect.provideContext(Effect.withSpan(Effect.void, SPAN_NAME, { attributes }), context);
    yield* runtime.disposeEffect;
    yield* waitForSpans({ where: (span) => span.name === SPAN_NAME });
  }).pipe(Effect.runPromise);

test("conforming", () => expectSpanExported({ "http.response.status_code": HTTP_OK }));

test("violating", () => expectSpanExported({ "http.response.status_code": String(HTTP_OK) }));
`;

/** @hime5 workers-otel.test.vitest-otlp-semconv.run */
interface Run {
  readonly exitCode: number;
  readonly output: string;
}

const createSemconvProject = (): Effect.Effect<
  string,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
  Effect.gen(function* semconvProject() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* fs.makeTempDirectoryScoped({ prefix: "workers-otel-semconv-" });
    const scopeDir = path.join(root, "node_modules", "@r_masseater");
    yield* fs.makeDirectory(scopeDir, { recursive: true });
    yield* fs.symlink(path.resolve(import.meta.dirname, ".."), path.join(scopeDir, "workers-otel"));
    yield* fs.writeFileString(path.join(root, "vite.config.ts"), VITE_CONFIG_SOURCE);
    yield* fs.writeFileString(path.join(root, "semconv.test.ts"), SEMCONV_TEST_SOURCE);
    return root;
  });

const runFixture = (
  fixture: string,
): Effect.Effect<
  Run,
  PlatformError.PlatformError,
  ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path | Scope.Scope
> =>
  Effect.gen(function* fixtureRun() {
    const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
    const root = yield* createSemconvProject();
    const handle = yield* spawner.spawn(
      ChildProcess.make("vp", ["test", "run", "--root", root, "-t", fixture], {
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

      expect(setup).toBeTypeOf("function");
      expect(run.exitCode).toBe(FAILURE);
      expect(run.output).toContain(
        "violation type_mismatch: Attribute 'http.response.status_code' has type 'string'",
      );
    }).pipe(Effect.scoped, services.runPromise),
  FIXTURE_TIMEOUT_MILLIS,
);
