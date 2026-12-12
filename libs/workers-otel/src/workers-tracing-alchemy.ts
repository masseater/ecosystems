import { Worker } from "@alchemy.run/cloudflare/Workers/Worker";
import type { WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import { effect as providerLayer, tryFindProviderRegistrationByType } from "alchemy/Provider";
import type { ProviderService } from "alchemy/Provider";
import { Array as Arr, Effect, Layer, Option, Order, Predicate, Record as Rec, pipe } from "effect";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

const laterDate = Order.max(Order.String);

/** @hime5 workers-otel.workers-tracing-alchemy.tracing-options */
export interface TracingOptions {
  readonly destinations?: readonly string[];
  readonly traceSampleRate?: number;
  readonly logSampleRate?: number;
  readonly tracePersist?: boolean;
}

const sampledAt = (rate: number | undefined): Readonly<{ headSamplingRate?: number }> =>
  pipe(
    Option.fromUndefinedOr(rate),
    Option.match({ onNone: () => ({}), onSome: (headSamplingRate) => ({ headSamplingRate }) }),
  );

const withDestinations =
  (added: readonly string[]) =>
  (own: readonly string[] | null | undefined): Readonly<{ destinations?: string[] }> => {
    const merged = pipe(
      Option.fromNullishOr(own),
      Option.getOrElse((): readonly string[] => []),
      Arr.appendAll(added),
      Arr.dedupe,
    );
    if (Arr.isReadonlyArrayEmpty(merged)) {
      return {};
    }
    return { destinations: merged };
  };

const isVersionOfAnotherWorker = ({ version }: WorkerProps): boolean =>
  pipe(
    Option.fromUndefinedOr(version),
    Option.exists(({ parent }) => Predicate.isNotUndefined(parent)),
  );

const optsOutOfTraces = ({ observability }: WorkerProps): boolean =>
  pipe(
    Option.fromUndefinedOr(observability),
    Option.flatMapNullishOr(({ traces }) => traces),
    Option.exists(({ enabled }) => enabled === false),
  );

const withIssues = (props: WorkerProps): WorkerProps => {
  const { observability = {} } = props;
  return {
    ...props,
    observability: { ...observability, issues: { enabled: true, ...observability.issues } },
  };
};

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
          invocationLogs: false,
          persist: true,
          ...sampledAt(options.logSampleRate),
          ...logs,
        },
        traces: {
          enabled: true,
          persist: options.tracePersist ?? true,
          ...sampledAt(options.traceSampleRate),
          ...traces,
          ...withDestinations(options.destinations ?? [])(destinations),
        },
      },
    };
  };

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

/** @hime5 workers-otel.workers-tracing-alchemy.worker-service */
export type WorkerService = ProviderService<Worker>;

/** @hime5 workers-otel.workers-tracing-alchemy.tunable */
type Tunable = Readonly<{ news: WorkerProps; olds?: WorkerProps | undefined }>;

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

const tunedReconcile =
  (options: TracingOptions) =>
  <Input extends Tunable, Output>(
    service: Readonly<{ reconcile: (input: Input) => Output }>,
  ): Readonly<{ reconcile: (input: Input) => Output }> => ({
    reconcile: (input) => service.reconcile(tracedInput(options)(input)),
  });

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

export const withWorkersTracing =
  (options: TracingOptions = {}) =>
  <Out, Error, In>(providers: Layer.Layer<Out, Error, In>): Layer.Layer<Out, Error, In> =>
    Layer.provideMerge(tracingProvider(options), providers);

export { COMPATIBILITY_DATE } from "#/config/index.ts";
