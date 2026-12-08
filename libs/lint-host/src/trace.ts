import { Array as Arr, Boolean as Bool, Effect, Order } from "effect";
import type { Option } from "effect";

/** @hime5 lint-host.trace.sampled */
const SAMPLED = "01";

/** @hime5 lint-host.trace.not-sampled */
const NOT_SAMPLED = "00";

/** @hime5 lint-host.trace.positioned */
export interface Positioned {
  readonly path: string;
  readonly line: number;
  readonly column?: number;
}

/** @hime5 lint-host.trace.line-start */
const LINE_START = 0;

const flagsOf = (sampled: boolean): string =>
  Bool.match(sampled, { onFalse: () => NOT_SAMPLED, onTrue: () => SAMPLED });

/** @hime5 lint-host.trace.traceparent */
export const traceparent: Effect.Effect<Option.Option<string>> = Effect.currentSpan.pipe(
  Effect.map((span) => `00-${span.traceId}-${span.spanId}-${flagsOf(span.sampled)}`),
  Effect.option,
);

const byPosition: Order.Order<Positioned> = Order.combine(
  Order.mapInput(Order.String, (found: Positioned) => found.path),
  Order.combine(
    Order.mapInput(Order.Number, (found: Positioned) => found.line),
    Order.mapInput(Order.Number, (found: Positioned) => found.column ?? LINE_START),
  ),
);

export const sortByPosition = <Found extends Positioned>(found: readonly Found[]): Found[] =>
  Arr.sort(found, byPosition);
