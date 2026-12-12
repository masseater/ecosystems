import { Worker } from "@alchemy.run/cloudflare/Workers/Worker";
import type { WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import { effect as providerLayer, tryFindProviderRegistrationByType } from "alchemy/Provider";
import type { ProviderService } from "alchemy/Provider";
import { noopSession } from "alchemy/Report";
import { Array as Arr, Effect, ManagedRuntime, Option } from "effect";
import { expect, test } from "vite-plus/test";

import { tuneService, withWorkersTracing } from "./workers-tracing-alchemy.ts";

/** @hime5 workers-otel.test.workers-tracing-provider.modes */
const MODES = 3;

/** @hime5 workers-otel.test.workers-tracing-provider.worker-service */
type WorkerService = ProviderService<Worker>;

/** @hime5 workers-otel.test.workers-tracing-provider.reconcile-input-type */
type ReconcileInput =
  Parameters<WorkerService["reconcile"]> extends readonly [infer Input] ? Input : never;

/** @hime5 workers-otel.test.workers-tracing-provider.reconcile-input */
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

/** @hime5 workers-otel.test.workers-tracing-provider.fake-variant */
const fakeVariant = {
  list: (): Effect.Effect<[]> => Effect.succeed([]),
  delete: (): Effect.Effect<void> => Effect.void,
  reconcile: ({ news }): Effect.Effect<never> => Effect.die(news),
} satisfies WorkerService;

/** @hime5 workers-otel.test.workers-tracing-provider.fake-provider */
const fakeProvider = {
  ...fakeVariant,
  modes: { live: Effect.succeed(fakeVariant), local: Effect.succeed(fakeVariant) },
} satisfies WorkerService;

const reconciledNews: (variant: Readonly<typeof fakeVariant>) => Effect.Effect<unknown> = (
  variant,
) => variant.reconcile(reconcileInput).pipe(Effect.catchDefect((news) => Effect.succeed(news)));

test("every mode of the Worker provider reconciles traced props with invocationLogs disabled", () =>
  Effect.gen(function* everyMode() {
    const tuned = tuneService({ tracePersist: false })(fakeProvider);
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
        {
          main: "a.ts",
          observability: {
            logs: { enabled: true, invocationLogs: false },
            traces: { enabled: true, persist: false },
            issues: { enabled: true },
          },
        },
        MODES,
      ),
    );
  }).pipe(Effect.runPromise));

/** @hime5 workers-otel.test.workers-tracing-provider.registration */
const registration = providerLayer(Worker, Effect.succeed(fakeProvider));

/** @hime5 workers-otel.test.workers-tracing-provider.stack */
const stack = registration.pipe(withWorkersTracing(), ManagedRuntime.make);

test("a stack's providers answer for Workers with the traced provider", () =>
  stack.runPromise(
    Effect.gen(function* registered() {
      const found = yield* tryFindProviderRegistrationByType<Worker>(Worker.Type);
      const modes = Option.flatMapNullishOr(found, (service) => service.modes);

      expect(Option.isSome(modes)).toBe(true);
      expect(Option.contains(modes, fakeProvider.modes)).toBe(false);
    }),
  ));
