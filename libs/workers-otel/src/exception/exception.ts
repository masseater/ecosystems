import { Array as Arr, Cause, LogLevel, Logger, Option, Predicate, pipe } from "effect";

/** @hime5 workers-otel.exception.exception-type */
export const EXCEPTION_TYPE = "exception.type";

/** @hime5 workers-otel.exception.exception-message */
export const EXCEPTION_MESSAGE = "exception.message";

/** @hime5 workers-otel.exception.exception-stacktrace */
export const EXCEPTION_STACKTRACE = "exception.stacktrace";

/** @hime5 workers-otel.exception.exception-repeated */
export const EXCEPTION_REPEATED = "exception.repeated";

/** @hime5 workers-otel.exception.exception-fields */
export interface ExceptionFields {
  readonly [EXCEPTION_TYPE]: string;
  readonly [EXCEPTION_MESSAGE]: string;
  readonly [EXCEPTION_STACKTRACE]: string;
}

/** @hime5 workers-otel.exception.repeated-fields */
export interface RepeatedFields {
  readonly [EXCEPTION_REPEATED]: true;
}

const stacktraceOf = (errors: readonly Error[]): string =>
  pipe(
    errors,
    Arr.map(({ stack }) => stack ?? ""),
    Arr.join("\n"),
  );

export const exceptionFieldsOf = (cause: Cause.Cause<unknown>): Option.Option<ExceptionFields> => {
  const errors = Cause.prettyErrors(cause, { includeCauseInStack: true });
  return pipe(
    Arr.head(errors),
    Option.map(({ name, message }) => ({
      [EXCEPTION_TYPE]: name,
      [EXCEPTION_MESSAGE]: message,
      [EXCEPTION_STACKTRACE]: stacktraceOf(errors),
    })),
  );
};

export const failedValues = (cause: Cause.Cause<unknown>): readonly unknown[] =>
  pipe(
    cause.reasons,
    Arr.flatMap((reason) => {
      if (Cause.isFailReason(reason)) {
        return [reason.error];
      }
      if (Cause.isDieReason(reason)) {
        return [reason.defect];
      }
      return [];
    }),
  );

export const isRemembered =
  (seen: WeakSet<object>) =>
  (value: unknown): boolean =>
    Predicate.isObjectKeyword(value) && seen.has(value);

export const remember =
  (seen: WeakSet<object>) =>
  (value: unknown): void => {
    if (Predicate.isObjectKeyword(value)) {
      seen.add(value);
    }
  };

export const withException = <
  Message,
  Output extends Readonly<{ annotations: Readonly<Record<string, unknown>> }>,
>(
  logger: Logger.Logger<Message, Output>,
): Logger.Logger<Message, Output> =>
  Logger.make((options) => {
    const output = logger.log(options);
    if (!LogLevel.isGreaterThanOrEqualTo(options.logLevel, "Warn")) {
      return output;
    }
    return options.cause.pipe(
      exceptionFieldsOf,
      Option.match({
        onNone: () => output,
        onSome: (fields) => ({ ...output, annotations: { ...output.annotations, ...fields } }),
      }),
    );
  });
