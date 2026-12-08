import { Worker } from "@alchemy.run/cloudflare/Workers/Worker";
import type { WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import { effect as providerLayer, tryFindProviderRegistrationByType } from "alchemy/Provider";
import type { ProviderService } from "alchemy/Provider";
import { Array as Arr, Effect, Layer, Option, Order, Predicate, Record as Rec, pipe } from "effect";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

/**
 * Picks the later of two ISO compatibility dates, so a worker never goes below the date tracing
 * needs.
 */
const laterDate = Order.max(Order.String);

/**
 * Settings for Cloudflare Workers observability: extra trace destinations and the head sampling
 * rates of traces and logs.
 */
export interface TracingOptions {
  readonly destinations?: readonly string[];
  readonly traceSampleRate?: number;
  readonly logSampleRate?: number;
}

/**
 * Gives the head sampling setting for a rate, or nothing when no rate is given so Cloudflare's
 * default applies.
 */
const sampledAt = (rate: number | undefined): Readonly<{ headSamplingRate?: number }> =>
  pipe(
    Option.fromUndefinedOr(rate),
    Option.match({ onNone: () => ({}), onSome: (headSamplingRate) => ({ headSamplingRate }) }),
  );

/** Appends the shared trace destinations to a worker's own, without duplicates. */
const withDestinations =
  (added: readonly string[]) =>
  (own: readonly string[] | null | undefined): string[] =>
    pipe(
      Option.fromNullishOr(own),
      Option.getOrElse((): readonly string[] => []),
      Arr.appendAll(added),
      Arr.dedupe,
    );

/**
 * Tells whether the props describe a version of a parent worker, whose observability the parent
 * owns.
 */
const isVersionOfAnotherWorker = ({ version }: WorkerProps): boolean =>
  pipe(
    Option.fromUndefinedOr(version),
    Option.exists(({ parent }) => Predicate.isNotUndefined(parent)),
  );

/** Tells whether a worker has turned traces off explicitly. */
const optsOutOfTraces = ({ observability }: WorkerProps): boolean =>
  pipe(
    Option.fromUndefinedOr(observability),
    Option.flatMapNullishOr(({ traces }) => traces),
    Option.exists(({ enabled }) => enabled === false),
  );

/** Turns on Cloudflare issue reporting for a worker unless it configures that itself. */
const withIssues = (props: WorkerProps): WorkerProps => {
  const { observability = {} } = props;
  return {
    ...props,
    observability: { ...observability, issues: { enabled: true, ...observability.issues } },
  };
};

/**
 * Turns on persisted logs and traces at the requested sampling, adds the shared destinations and
 * raises the compatibility date to the one tracing needs, keeping the worker's own settings.
 */
const withTraces =
  (options: TracingOptions) =>
  (props: WorkerProps): WorkerProps => {
    const { observability = {}, compatibility = {} } = props;
    const { logs, traces } = observability;
    const destinations = pipe(
      Option.fromNullishOr(traces),
      Option.flatMapNullishOr((own) => own.destinations),
      Option.getOrUndefined,
    );
    return {
      ...props,
      compatibility: {
        ...compatibility,
        date: laterDate(compatibility.date ?? COMPATIBILITY_DATE, COMPATIBILITY_DATE),
      },
      observability: {
        ...observability,
        enabled: true,
        logs: {
          enabled: true,
          invocationLogs: true,
          persist: true,
          ...sampledAt(options.logSampleRate),
          ...logs,
        },
        traces: {
          enabled: true,
          persist: true,
          ...sampledAt(options.traceSampleRate),
          ...traces,
          destinations: withDestinations(options.destinations ?? [])(destinations),
        },
      },
    };
  };

/**
 * Gives worker props the observability every deployed worker should have, leaving versions alone
 * and respecting a worker that opts out of traces.
 */
export const traced =
  (options: TracingOptions = {}) =>
  (props: WorkerProps): WorkerProps => {
    if (isVersionOfAnotherWorker(props)) {
      return props;
    }
    const issued = withIssues(props);
    if (optsOutOfTraces(props)) {
      return issued;
    }
    return withTraces(options)(issued);
  };

/** Alchemy provider service that creates and updates Cloudflare Workers. */
export type WorkerService = ProviderService<Worker>;

/** Provider input holding the new worker props and, on update, the previous ones. */
type Tunable = Readonly<{ news: WorkerProps; olds?: WorkerProps | undefined }>;

/**
 * Applies the tracing settings to both the new and the previous props of a provider input, so diffs
 * compare like with like.
 */
const tracedInput =
  (options: TracingOptions) =>
  <Input extends Tunable>(input: Input): Input => ({
    ...input,
    news: traced(options)(input.news),
    ...pipe(
      Option.fromUndefinedOr(input.olds),
      Option.match({ onNone: () => ({}), onSome: (olds) => ({ olds: traced(options)(olds) }) }),
    ),
  });

/** Wraps a provider's reconcile so each worker it deploys gets the tracing settings. */
const tunedReconcile =
  (options: TracingOptions) =>
  <Input extends Tunable, Output>(
    service: Readonly<{ reconcile: (input: Input) => Output }>,
  ): Readonly<{ reconcile: (input: Input) => Output }> => ({
    reconcile: (input) => service.reconcile(tracedInput(options)(input)),
  });

/** Wraps a provider's optional precreate so precreated workers also get the tracing settings. */
const tunedPrecreate =
  (options: TracingOptions) =>
  <Input extends Tunable, Output>(
    service: Readonly<{ precreate?: ((input: Input) => Output) | undefined }>,
  ): Readonly<{ precreate?: (input: Input) => Output }> =>
    pipe(
      Option.fromUndefinedOr(service.precreate),
      Option.match({
        onNone: () => ({}),
        onSome: (precreate) => ({
          precreate: (input: Input): Output => precreate(tracedInput(options)(input)),
        }),
      }),
    );

/**
 * Wraps the Worker provider service, including each of its modes, so every worker it handles is
 * deployed with tracing.
 */
export const tuneService =
  (options: TracingOptions) =>
  <Service extends WorkerService>(service: Service): Service => ({
    ...service,
    ...tunedReconcile(options)(service),
    ...tunedPrecreate(options)(service),
    ...pipe(
      Option.fromUndefinedOr(service.modes),
      Option.match({
        onNone: () => ({}),
        onSome: (modes) => {
          const tune = tuneService(options);
          return { modes: pipe(modes, Rec.map(Effect.map(tune))) };
        },
      }),
    ),
  });

/**
 * Layer that replaces the registered Worker provider with one that applies the tracing settings.
 */
const tracingProvider = (options: TracingOptions): Layer.Layer<never> => {
  const tune = tuneService(options);
  return providerLayer(
    Worker,
    tryFindProviderRegistrationByType<Worker>(Worker.Type).pipe(
      Effect.flatMap(Effect.fromOption),
      Effect.map(tune),
      Effect.orDie,
    ),
  );
};

/**
 * Adds tracing to every Worker an Alchemy stack deploys by layering the tuned provider over the
 * given providers.
 */
export const withWorkersTracing =
  (options: TracingOptions = {}) =>
  <Out, Error, In>(providers: Layer.Layer<Out, Error, In>): Layer.Layer<Out, Error, In> =>
    Layer.provideMerge(tracingProvider(options), providers);

export { COMPATIBILITY_DATE } from "#/config/index.ts";
export { DEFAULT_DESTINATION, traceSink } from "#/sink-traces/index.ts";
export type { TraceSinkProps } from "#/sink-traces/index.ts";
