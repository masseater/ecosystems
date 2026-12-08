import { Worker } from "@alchemy.run/cloudflare/Workers/Worker";
import type { WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import { effect as providerLayer, tryFindProviderRegistrationByType } from "alchemy/Provider";
import type { ProviderService } from "alchemy/Provider";
import { noopSession } from "alchemy/Report";
import { Array as Arr, Effect, ManagedRuntime, Option } from "effect";
import { expect, test } from "vite-plus/test";

import {
  COMPATIBILITY_DATE,
  traced,
  tuneService,
  withWorkersTracing,
} from "./workers-tracing-alchemy.ts";

/**
 * Name of the observability destination traces are sent to.
 * @hime5 workers-otel.test.workers-tracing-provider.trace-destination
 */
const TRACE_DESTINATION = "traces";

/**
 * Tracing options used across the tests, sending traces to that destination.
 * @hime5 workers-otel.test.workers-tracing-provider.options
 */
const OPTIONS = { destinations: [TRACE_DESTINATION] };

/**
 * Compatibility date older than required, which must be raised.
 * @hime5 workers-otel.test.workers-tracing-provider.old-date
 */
const OLD_DATE = "2026-01-01";

/**
 * Compatibility date newer than required, which must be kept.
 * @hime5 workers-otel.test.workers-tracing-provider.new-date
 */
const NEW_DATE = "2026-12-01";

/**
 * Count of provider entry points checked: the default plus live and local modes.
 * @hime5 workers-otel.test.workers-tracing-provider.modes
 */
const MODES = 3;

test("a Worker gets logs, traces, Issues, the trace destination and a new enough compatibility date", () => {
  expect(traced(OPTIONS)({ main: "worker.ts", compatibility: { date: OLD_DATE } })).toMatchObject({
    main: "worker.ts",
    compatibility: { date: COMPATIBILITY_DATE },
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: true, persist: true },
      traces: { enabled: true, persist: true, destinations: [TRACE_DESTINATION] },
      issues: { enabled: true },
    },
  });
});

test("a Worker keeps its own newer date, log and trace settings and destinations", () => {
  expect(
    traced(OPTIONS)({
      compatibility: { date: NEW_DATE, flags: ["nodejs_compat"] },
      observability: {
        logs: { enabled: true, invocationLogs: false },
        traces: { persist: false, destinations: ["elsewhere", TRACE_DESTINATION] },
      },
    }),
  ).toMatchObject({
    compatibility: { date: NEW_DATE, flags: ["nodejs_compat"] },
    observability: {
      logs: { invocationLogs: false },
      traces: { enabled: true, persist: false, destinations: ["elsewhere", TRACE_DESTINATION] },
    },
  });
});

test("the sampling rates apply to every Worker that sets none of its own", () => {
  expect(
    traced({ ...OPTIONS, traceSampleRate: 0.1, logSampleRate: 0.2 })({
      observability: { logs: { enabled: true, invocationLogs: true, headSamplingRate: 1 } },
    }),
  ).toMatchObject({
    observability: {
      logs: { headSamplingRate: 1 },
      traces: { headSamplingRate: 0.1 },
    },
  });
});

test("a version of another Worker is left alone", () => {
  const props: WorkerProps = { version: { parent: "site" } };

  expect(traced(OPTIONS)(props)).toBe(props);
});

test("a Worker that turns its traces off still gets Issues and nothing else", () => {
  expect(traced(OPTIONS)({ observability: { traces: { enabled: false } } })).toStrictEqual({
    observability: { traces: { enabled: false }, issues: { enabled: true } },
  });
});

test("a Worker that turns Issues off keeps it off", () => {
  expect(traced(OPTIONS)({ observability: { issues: { enabled: false } } })).toMatchObject({
    observability: { issues: { enabled: false }, traces: { enabled: true } },
  });
});

test("a Worker that tags its own versions is still traced", () => {
  expect(traced(OPTIONS)({ version: { tag: "release" } })).toMatchObject({
    version: { tag: "release" },
    observability: { traces: { enabled: true, destinations: [TRACE_DESTINATION] } },
  });
});

/** Provider implementation for Alchemy Worker resources. */
type WorkerService = ProviderService<Worker>;

/** Argument the Worker provider receives when reconciling a resource. */
type ReconcileInput =
  Parameters<WorkerService["reconcile"]> extends readonly [infer Input] ? Input : never;

/**
 * Reconcile call for a new Worker, used to see what props reach the provider.
 * @hime5 workers-otel.test.workers-tracing-provider.reconcile-input
 */
const reconcileInput: ReconcileInput = {
  id: "app",
  fqn: "app",
  instanceId: "app",
  news: { main: "a.ts" },
  olds: Option.getOrUndefined(Option.none<WorkerProps>()),
  output: Option.getOrUndefined(Option.none()),
  session: noopSession,
  bindings: [],
};

/**
 * Stand-in provider whose reconcile fails with the props it got, so a test can read them.
 * @hime5 workers-otel.test.workers-tracing-provider.fake-variant
 */
const fakeVariant = {
  list: (): Effect.Effect<[]> => Effect.succeed([]),
  delete: (): Effect.Effect<void> => Effect.void,
  reconcile: ({ news }): Effect.Effect<never> => Effect.die(news),
} satisfies WorkerService;

/**
 * Stand-in Worker provider with live and local modes, each the props-capturing fake.
 * @hime5 workers-otel.test.workers-tracing-provider.fake-provider
 */
const fakeProvider = {
  ...fakeVariant,
  modes: { live: Effect.succeed(fakeVariant), local: Effect.succeed(fakeVariant) },
} satisfies WorkerService;

/** Gets the props a provider variant was asked to reconcile. */
const reconciledNews: (variant: Readonly<typeof fakeVariant>) => Effect.Effect<unknown> = (
  variant,
) => variant.reconcile(reconcileInput).pipe(Effect.catchDefect((news) => Effect.succeed(news)));

test("every mode of the Worker provider reconciles traced props", () =>
  Effect.gen(function* everyMode() {
    const tuned = tuneService(OPTIONS)(fakeProvider);
    const news = yield* Effect.all(
      [
        reconciledNews(tuned),
        tuned.modes.live.pipe(Effect.flatMap(reconciledNews)),
        tuned.modes.local.pipe(Effect.flatMap(reconciledNews)),
      ],
      { concurrency: 1 },
    );

    expect(news).toMatchObject(
      Arr.replicate(
        { main: "a.ts", observability: { traces: { destinations: [TRACE_DESTINATION] } } },
        MODES,
      ),
    );
  }).pipe(Effect.runPromise));

/**
 * Layer registering the fake provider for Worker resources.
 * @hime5 workers-otel.test.workers-tracing-provider.registration
 */
const registration = providerLayer(Worker, Effect.succeed(fakeProvider));

/**
 * Runtime with the fake registration wrapped by workers tracing, to see which provider a stack
 * resolves.
 * @hime5 workers-otel.test.workers-tracing-provider.stack
 */
const stack = registration.pipe(withWorkersTracing(OPTIONS), ManagedRuntime.make);

test("a stack's providers answer for Workers with the traced provider", () =>
  stack.runPromise(
    Effect.gen(function* registered() {
      const found = yield* tryFindProviderRegistrationByType<Worker>(Worker.Type);
      const modes = Option.flatMapNullishOr(found, (service) => service.modes);

      expect(Option.isSome(modes)).toBe(true);
      expect(Option.contains(modes, fakeProvider.modes)).toBe(false);
    }),
  ));
