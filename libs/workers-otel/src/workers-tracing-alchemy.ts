import { Worker } from "@alchemy.run/cloudflare/Workers/Worker";
import type { WorkerProps } from "@alchemy.run/cloudflare/Workers/Worker";
import { effect as providerLayer, tryFindProviderRegistrationByType } from "alchemy/Provider";
import type { ProviderError, ProviderService } from "alchemy/Provider";
import type { Context } from "effect";
import {
  Array as Arr,
  Effect,
  Layer,
  Number as Num,
  Option,
  Order,
  Predicate,
  Record as Rec,
  pipe,
} from "effect";

import { COMPATIBILITY_DATE } from "#/config/index.ts";

const laterDate = Order.max(Order.String);

export interface TracingOptions<Requirements = never> {
  readonly destinations?: readonly string[];
  readonly traceSampleRate?: number;
  readonly logSampleRate?: number;
  readonly tracePersist?: boolean;
  readonly demotedRate?: (
    scriptName: string,
  ) => Effect.Effect<Option.Option<number>, ProviderError, Requirements>;
}

/** @hime5 workers-otel.workers-tracing-alchemy.full-rate */
const FULL_RATE = 1;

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
  <Requirements>(options: TracingOptions<Requirements>) =>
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
  <Requirements = never>(options: TracingOptions<Requirements> = {}) =>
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

/** @hime5 workers-otel.workers-tracing-alchemy.reconcilable */
type Reconcilable = Tunable & Readonly<{ output?: Readonly<{ workerName: string }> | undefined }>;

/** @hime5 workers-otel.workers-tracing-alchemy.demotion */
type Demotion = (scriptName: string) => Effect.Effect<Option.Option<number>, ProviderError>;

const tracedInput =
  <Requirements>(options: TracingOptions<Requirements>) =>
  <Input extends Tunable>(input: Input): Input => ({
    ...input,
    news: traced(options)(input.news),
    ...pipe(
      Option.fromUndefinedOr(input.olds),
      Option.match({ onNone: () => ({}), onSome: (olds) => ({ olds: traced(options)(olds) }) }),
    ),
  });

const lowered = (rate: number, own: number | null | undefined): number =>
  Num.min(rate, own ?? FULL_RATE);

const demotedProps = (props: WorkerProps, rate: number): WorkerProps => {
  const { observability = {} } = props;
  const { logs, traces } = observability;
  return {
    ...props,
    observability: {
      ...observability,
      ...pipe(
        Option.fromNullishOr(logs),
        Option.match({
          onNone: () => ({}),
          onSome: (own) => ({
            logs: { ...own, headSamplingRate: lowered(rate, own.headSamplingRate) },
          }),
        }),
      ),
      ...pipe(
        Option.fromNullishOr(traces),
        Option.match({
          onNone: () => ({}),
          onSome: (own) => ({
            traces: { ...own, headSamplingRate: lowered(rate, own.headSamplingRate) },
          }),
        }),
      ),
    },
  };
};

const demotedInput =
  (demotion: Demotion) =>
  <Input extends Reconcilable>(input: Input): Effect.Effect<Input, ProviderError> =>
    pipe(
      Option.fromUndefinedOr(input.output),
      Option.match({
        onNone: () => Effect.succeed(input),
        onSome: ({ workerName }) =>
          demotion(workerName).pipe(
            Effect.map(
              Option.match({
                onNone: () => input,
                onSome: (rate) => ({ ...input, news: demotedProps(input.news, rate) }),
              }),
            ),
          ),
      }),
    );

const tunedReconcile =
  <Requirements>(options: TracingOptions<Requirements>, demotion: Demotion) =>
  <Input extends Reconcilable, Output, Failure>(
    service: Readonly<{ reconcile: (input: Input) => Effect.Effect<Output, Failure> }>,
  ): Readonly<{ reconcile: (input: Input) => Effect.Effect<Output, Failure | ProviderError> }> => ({
    reconcile: (input) =>
      demotedInput(demotion)(tracedInput(options)(input)).pipe(Effect.flatMap(service.reconcile)),
  });

const tunedPrecreate =
  <Requirements>(options: TracingOptions<Requirements>) =>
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

const notDemoted: Demotion = () => Effect.succeedNone;

const tuneWith =
  <Requirements>(options: TracingOptions<Requirements>, demotion: Demotion) =>
  <Service extends WorkerService>(service: Service): Service => ({
    ...service,
    ...tunedReconcile(options, demotion)(service),
    ...tunedPrecreate(options)(service),
    ...pipe(
      Option.fromUndefinedOr(service.modes),
      Option.match({
        onNone: () => ({}),
        onSome: (modes) => {
          const tune = tuneWith(options, demotion);
          return { modes: pipe(modes, Rec.map(Effect.map(tune))) };
        },
      }),
    ),
  });

export const tuneService = (
  options: TracingOptions,
): (<Service extends WorkerService>(service: Service) => Service) =>
  tuneWith(
    options,
    pipe(
      Option.fromUndefinedOr(options.demotedRate),
      Option.getOrElse(() => notDemoted),
    ),
  );

const demotionIn =
  <Requirements>(options: TracingOptions<Requirements>) =>
  (context: Context.Context<Requirements>): Demotion =>
    pipe(
      Option.fromUndefinedOr(options.demotedRate),
      Option.match({
        onNone: () => notDemoted,
        onSome:
          (demotedRate): Demotion =>
          (scriptName) =>
            demotedRate(scriptName).pipe(Effect.provideContext(context)),
      }),
    );

const tracingProvider = <Requirements>(
  options: TracingOptions<Requirements>,
): Layer.Layer<never, never, Requirements> =>
  providerLayer(
    Worker,
    Effect.gen(function* tunedProvider() {
      const context = yield* Effect.context<Requirements>();
      const tune = tuneWith(options, demotionIn(options)(context));
      return yield* tryFindProviderRegistrationByType<Worker>(Worker.Type).pipe(
        Effect.flatMap(Effect.fromOption),
        Effect.map(tune),
        Effect.orDie,
      );
    }),
  );

export const withWorkersTracing =
  <Requirements = never>(options: TracingOptions<Requirements> = {}) =>
  <Out, Error, In>(
    providers: Layer.Layer<Out, Error, In>,
  ): Layer.Layer<Out, Error, In | Exclude<Requirements, Out>> =>
    Layer.provideMerge(tracingProvider(options), providers);

export { COMPATIBILITY_DATE } from "#/config/index.ts";
