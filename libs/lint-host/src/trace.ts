import { Array as Arr, Boolean as Bool, Effect, Order } from "effect";
import type { Option } from "effect";

/**
 * Trace flag of a sampled span.
 * @hime5 lint-host.trace.sampled
 */
const SAMPLED = "01";

/**
 * Trace flag of a span that is not sampled.
 * @hime5 lint-host.trace.not-sampled
 */
const NOT_SAMPLED = "00";

/** A problem placed at a file, line and column. */
export interface Positioned {
  readonly path: string;
  readonly line: number;
  readonly column?: number;
}

/**
 * Column used when a problem has none.
 * @hime5 lint-host.trace.line-start
 */
const LINE_START = 0;

/** Writes the trace flags of a span. */
const flagsOf = (sampled: boolean): string =>
  Bool.match(sampled, { onFalse: () => NOT_SAMPLED, onTrue: () => SAMPLED });

/**
 * Trace context of the current span, to hand to native code.
 * @hime5 lint-host.trace.traceparent
 */
export const traceparent: Effect.Effect<Option.Option<string>> = Effect.currentSpan.pipe(
  Effect.map((span) => `00-${span.traceId}-${span.spanId}-${flagsOf(span.sampled)}`),
  Effect.option,
);

/** Orders problems by file, line and column. */
const byPosition: Order.Order<Positioned> = Order.combine(
  Order.mapInput(Order.String, (found: Positioned) => found.path),
  Order.combine(
    Order.mapInput(Order.Number, (found: Positioned) => found.line),
    Order.mapInput(Order.Number, (found: Positioned) => found.column ?? LINE_START),
  ),
);

/** Puts problems in reading order. */
export const sortByPosition = <Found extends Positioned>(found: readonly Found[]): Found[] =>
  Arr.sort(found, byPosition);
