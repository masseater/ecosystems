import {
  Array as Arr,
  Effect,
  Exit,
  Function,
  Inspectable,
  LogLevel,
  MutableRef,
  Logger,
  Option,
  Record as Rec,
  References,
  Schema,
  pipe,
} from "effect";
import type { Cause } from "effect";

import {
  EXCEPTION_REPEATED,
  exceptionFieldsOf,
  failedValues,
  isRemembered,
  remember,
} from "#/exception/index.ts";
import { failures } from "#/failure.ts";

import type { TailSampleBuffer, TailSampleLogEntry } from "./decision.ts";

/** @hime5 workers-otel.tail-sampling.outcome.default-ok-status */
const DEFAULT_OK_STATUS = 200;

/** @hime5 workers-otel.tail-sampling.outcome.default-error-status */
const DEFAULT_ERROR_STATUS = 500;

/** @hime5 workers-otel.tail-sampling.outcome.zero */
const ZERO = 0;

/** @hime5 workers-otel.tail-sampling.outcome.status-carrier */
const StatusCarrier = Schema.Struct({ status: Schema.Finite });

const decodeStatusCarrier = Schema.decodeUnknownOption(StatusCarrier);

export const responseStatusOf = (value: unknown): Option.Option<number> => {
  if (value instanceof Response) {
    return Option.some(value.status);
  }
  return pipe(
    decodeStatusCarrier(value),
    Option.map(({ status }) => status),
  );
};

const fieldsOf = (cause: Cause.Cause<unknown>): Partial<TailSampleLogEntry> =>
  cause.pipe(
    exceptionFieldsOf,
    Option.getOrElse(() => ({})),
  );

const rememberAll = (seen: WeakSet<object>, values: readonly unknown[]): void => {
  for (const value of values) {
    remember(seen)(value);
  }
};

const isAllRemembered = (seen: WeakSet<object>, values: readonly unknown[]): boolean =>
  pipe(values, Arr.every(isRemembered(seen)));

const exceptionEntry = (
  cause: Cause.Cause<unknown>,
  isError: boolean,
  seen: WeakSet<object>,
): Partial<TailSampleLogEntry> => {
  const values = cause.pipe(failedValues);
  if (!Arr.isReadonlyArrayNonEmpty(values)) {
    return {};
  }
  if (!isError) {
    return fieldsOf(cause);
  }
  if (isAllRemembered(seen, values)) {
    return { [EXCEPTION_REPEATED]: true };
  }
  rememberAll(seen, values);
  return fieldsOf(cause);
};

const annotationsField = (
  annotations: Readonly<Record<string, unknown>>,
): Readonly<{ annotations?: Readonly<Record<string, unknown>> }> => {
  if (Rec.keys(annotations).length > ZERO) {
    return { annotations };
  }
  return {};
};

/** @hime5 workers-otel.tail-sampling.outcome.request-state */
export interface RequestState {
  readonly buffer: TailSampleBuffer;
  readonly seen: WeakSet<object>;
  readonly markError: () => void;
}

const messageOf = (message: unknown): string =>
  pipe(
    Arr.ensure(message),
    Arr.map((part) => Inspectable.toStringUnknown(part)),
    Arr.join(" "),
  );

export const bufferLogger = ({
  buffer,
  seen,
  markError,
}: RequestState): Logger.Logger<unknown, void> =>
  Logger.make(({ logLevel, message, date, fiber, cause }) => {
    const isError = LogLevel.isGreaterThanOrEqualTo(logLevel, "Error");
    if (isError) {
      markError();
    }
    buffer.recordLog({
      level: logLevel,
      message: messageOf(message),
      timestampMs: date.getTime(),
      ...annotationsField(fiber.getRef(References.CurrentLogAnnotations)),
      ...exceptionEntry(cause, isError, seen),
    });
  });

const failedStatusOf = (cause: Cause.Cause<unknown>): Option.Option<number> =>
  cause.pipe(
    failedValues,
    Arr.findFirst((value) => responseStatusOf(value)),
  );

const defaultStatus = ({
  failed,
  respondedAt,
}: Readonly<{ failed: boolean; respondedAt: Option.Option<number> }>): Option.Option<number> => {
  if (failed) {
    return Option.some(DEFAULT_ERROR_STATUS);
  }
  return Option.as(respondedAt, DEFAULT_OK_STATUS);
};

/** @hime5 workers-otel.tail-sampling.outcome.failure-recorder */
interface FailureRecorder {
  readonly buffer: TailSampleBuffer;
  readonly seen: WeakSet<object>;
  readonly now: () => number;
}

const recordUnloggedFailure = (
  { buffer, seen, now }: FailureRecorder,
  failed: Cause.Cause<unknown>,
): void => {
  const values = failed.pipe(failedValues);
  if (isAllRemembered(seen, values)) {
    return;
  }
  rememberAll(seen, values);
  buffer.recordLog({
    level: "Error",
    message: "request failed",
    timestampMs: now(),
    ...fieldsOf(failed),
  });
};

/** @hime5 workers-otel.tail-sampling.outcome.outcome-snapshot */
export interface OutcomeSnapshot {
  readonly hasError: boolean;
  readonly statusCode: number | undefined;
  readonly traceId: Option.Option<string>;
  readonly respondedAt: Option.Option<number>;
}

/** @hime5 workers-otel.tail-sampling.outcome.outcome-tracker */
export interface OutcomeTracker {
  readonly read: () => OutcomeSnapshot;
  readonly logger: Logger.Logger<unknown, void>;
  readonly recordSpanTraceId: (spanTraceId: string) => void;
  readonly onExit: <Success, Failure>(exit: Exit.Exit<Success, Failure>) => Effect.Effect<void>;
  readonly onStreamExit: <Failure>(exit: Exit.Exit<unknown, Failure>) => Effect.Effect<void>;
}

/** @hime5 workers-otel.tail-sampling.outcome.initial-outcome */
export type InitialOutcome = Readonly<{
  status: number | undefined;
  traceId: Option.Option<string>;
}>;

/** @hime5 workers-otel.tail-sampling.outcome.outcome-state */
interface OutcomeState {
  readonly hasError: boolean;
  readonly failed: boolean;
  readonly statusCode: Option.Option<number>;
  readonly traceId: Option.Option<string>;
  readonly respondedAt: Option.Option<number>;
}

const snapshotOf = (state: OutcomeState): OutcomeSnapshot => ({
  hasError: state.hasError,
  statusCode: pipe(
    state.statusCode,
    Option.orElse(() => defaultStatus(state)),
    Option.getOrUndefined,
  ),
  traceId: state.traceId,
  respondedAt: state.respondedAt,
});

const failureRecorder =
  (state: MutableRef.MutableRef<OutcomeState>, recorder: FailureRecorder) =>
  (cause: Cause.Cause<unknown>): void => {
    const failedCause = failures(cause);
    if (Option.isNone(failedCause)) {
      MutableRef.update(state, (current) => ({
        ...current,
        statusCode: cause.pipe(
          failedStatusOf,
          Option.orElse(() => current.statusCode),
        ),
      }));
      return;
    }
    MutableRef.update(state, (current) => ({
      ...current,
      failed: true,
      hasError: true,
      statusCode: cause.pipe(
        failedStatusOf,
        Option.orElse(() => current.statusCode),
      ),
    }));
    recordUnloggedFailure(recorder, failedCause.value);
  };

const successRecorder =
  (state: MutableRef.MutableRef<OutcomeState>, now: () => number) =>
  (value: unknown): void => {
    MutableRef.update(state, (current) => ({
      ...current,
      respondedAt: Option.some(now()),
      statusCode: Option.orElse(responseStatusOf(value), () => current.statusCode),
    }));
  };

export const createOutcomeTracker = (
  buffer: TailSampleBuffer,
  initial: InitialOutcome,
  now: () => number,
): OutcomeTracker => {
  const state = MutableRef.make<OutcomeState>({
    hasError: false,
    failed: false,
    statusCode: Option.fromUndefinedOr(initial.status),
    traceId: initial.traceId,
    respondedAt: Option.none(),
  });
  const seen = new WeakSet<object>();
  const onFailure = failureRecorder(state, { buffer, seen, now });
  const onSuccess = successRecorder(state, now);
  return {
    read: () => state.pipe(MutableRef.get, snapshotOf),
    logger: bufferLogger({
      buffer,
      seen,
      markError: (): void => {
        MutableRef.update(state, (current) => ({ ...current, hasError: true }));
      },
    }),
    recordSpanTraceId: (spanTraceId): void => {
      MutableRef.update(state, (current) => ({
        ...current,
        traceId: Option.orElse(current.traceId, () => Option.some(spanTraceId)),
      }));
    },
    onExit: (exit) =>
      Effect.sync(() => {
        Exit.match(exit, { onFailure, onSuccess });
      }),
    onStreamExit: (exit) =>
      Effect.sync(() => {
        Exit.match(exit, { onFailure, onSuccess: Function.constVoid });
      }),
  };
};
