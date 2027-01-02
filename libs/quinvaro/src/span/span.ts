import { Option } from "effect";

/** @hime5 quinvaro.span.span */
export interface Span {
  readonly start: number;
  readonly end: number;
}

/** @hime5 quinvaro.span.no-overlap */
const NO_OVERLAP = 0;

export const overlap = (left: Span, right: Span): Option.Option<Span> => {
  const start = Math.max(left.start, right.start);
  const end = Math.min(left.end, right.end);
  return Option.liftPredicate({ start, end }, (shared) => shared.end > shared.start);
};

export const overlapLength = (left: Span, right: Span): number =>
  Math.max(NO_OVERLAP, Math.min(left.end, right.end) - Math.max(left.start, right.start));
