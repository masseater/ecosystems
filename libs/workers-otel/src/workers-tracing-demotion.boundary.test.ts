import type { Worker, WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import type { ProviderService } from "alchemy/Provider";
import { noopSession } from "alchemy/Report";
import { Effect, MutableRef, Option, pipe } from "effect";
import { expect, test } from "vite-plus/test";

import { tuneService } from "./workers-tracing-alchemy.ts";

type TracingOptions = NonNullable<Parameters<typeof tuneService>[0]>;

/** @hime5 workers-otel.test.workers-tracing-demotion.worker-name */
const WORKER_NAME = "app-website";

/** @hime5 workers-otel.test.workers-tracing-demotion.demoted */
const DEMOTED = 0.1;

/** @hime5 workers-otel.test.workers-tracing-demotion.own */
const OWN = 0.05;

/** @hime5 workers-otel.test.workers-tracing-demotion.full */
const FULL = 1;

/** @hime5 workers-otel.test.workers-tracing-demotion.worker-service */
type WorkerService = ProviderService<Worker>;

/** @hime5 workers-otel.test.workers-tracing-demotion.reconcile-input */
type ReconcileInput =
  Parameters<WorkerService["reconcile"]> extends readonly [infer Input] ? Input : never;

type Output = NonNullable<ReconcileInput["output"]>;

/** @hime5 workers-otel.test.workers-tracing-demotion.rates */
interface Rates {
  readonly logs: number | "none";
  readonly traces: number | "none";
}

/** @hime5 workers-otel.test.workers-tracing-demotion.no-string */
const noString = Option.getOrUndefined(Option.none<string>());

/** @hime5 workers-otel.test.workers-tracing-demotion.no-boolean */
const noBoolean = Option.getOrUndefined(Option.none<boolean>());

/** @hime5 workers-otel.test.workers-tracing-demotion.no-domain */
const noDomain = Option.getOrUndefined(Option.none<NonNullable<Output["domain"]>>());

/** @hime5 workers-otel.test.workers-tracing-demotion.no-tags */
const noTags = Option.getOrUndefined(Option.none<string[]>());

/** @hime5 workers-otel.test.workers-tracing-demotion.no-props */
const noProps = Option.getOrUndefined(Option.none<WorkerProps>());

/** @hime5 workers-otel.test.workers-tracing-demotion.no-output */
const noOutput = Option.getOrUndefined(Option.none<Output>());

/** @hime5 workers-otel.test.workers-tracing-demotion.deployed-output */
const DEPLOYED_OUTPUT: Output = {
  workerId: "id",
  workerName: WORKER_NAME,
  namespace: noString,
  logpush: noBoolean,
  url: noString,
  urls: [],
  domain: noDomain,
  tags: noTags,
  durableObjectNamespaces: {},
  accountId: "account",
  routes: [],
  crons: [],
};

const inputOf = (output: Output | undefined): ReconcileInput => ({
  id: "app",
  fqn: "app",
  instanceId: "app",
  news: { main: "a.ts" },
  olds: noProps,
  output,
  session: noopSession,
  bindings: [],
});

const rateOf = (): number | "none" => "none";

const reconciledRates = (
  options: TracingOptions,
  output: Output | undefined,
): Effect.Effect<Rates> => {
  const received = MutableRef.make<WorkerProps>({});
  const fakeVariant = {
    list: (): Effect.Effect<[]> => Effect.succeed([]),
    delete: (): Effect.Effect<void> => Effect.void,
    reconcile: ({ news }): Effect.Effect<never> =>
      Effect.sync(() => MutableRef.set(received, news)).pipe(Effect.andThen(Effect.die(news))),
  } satisfies WorkerService;
  return tuneService(options)(fakeVariant)
    .reconcile(inputOf(output))
    .pipe(
      Effect.catchDefect(() => Effect.void),
      Effect.map(() => {
        const observability = Option.fromNullishOr(MutableRef.get(received).observability);
        return {
          logs: pipe(
            observability,
            Option.flatMapNullishOr(({ logs }) => logs),
            Option.flatMapNullishOr(({ headSamplingRate }) => headSamplingRate),
            Option.getOrElse(rateOf),
          ),
          traces: pipe(
            observability,
            Option.flatMapNullishOr(({ traces }) => traces),
            Option.flatMapNullishOr(({ headSamplingRate }) => headSamplingRate),
            Option.getOrElse(rateOf),
          ),
        };
      }),
    );
};

const demotedTo =
  (rate: number): NonNullable<TracingOptions["demotedRate"]> =>
  (scriptName) =>
    Effect.succeed(
      pipe(
        Option.some(rate),
        Option.filter(() => scriptName === WORKER_NAME),
      ),
    );

test("a demoted Worker is reconciled with its demoted rate when it has none of its own", () =>
  reconciledRates({ demotedRate: demotedTo(DEMOTED) }, DEPLOYED_OUTPUT).pipe(
    Effect.tap((rates) =>
      Effect.sync(() => {
        expect(rates).toStrictEqual({ logs: DEMOTED, traces: DEMOTED });
      }),
    ),
    Effect.runPromise,
  ));

test("a demoted Worker keeps its own rate when it is lower than the demoted one", () =>
  reconciledRates(
    { demotedRate: demotedTo(DEMOTED), traceSampleRate: OWN, logSampleRate: FULL },
    DEPLOYED_OUTPUT,
  ).pipe(
    Effect.tap((rates) =>
      Effect.sync(() => {
        expect(rates).toStrictEqual({ logs: DEMOTED, traces: OWN });
      }),
    ),
    Effect.runPromise,
  ));

test("a Worker without deployed output or without demotion keeps its own rates", () =>
  Effect.all(
    [
      reconciledRates({ demotedRate: demotedTo(DEMOTED) }, noOutput),
      reconciledRates({ traceSampleRate: OWN }, DEPLOYED_OUTPUT),
    ],
    { concurrency: 1 },
  ).pipe(
    Effect.tap((rates) =>
      Effect.sync(() => {
        expect(rates).toStrictEqual([
          { logs: "none", traces: "none" },
          { logs: "none", traces: OWN },
        ]);
      }),
    ),
    Effect.runPromise,
  ));
