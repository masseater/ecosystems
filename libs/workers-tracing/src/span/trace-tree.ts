import { Array as Arr, Option, Order, Predicate, Record as Rec, String as Str, pipe } from "effect";

import {
  MARKER,
  NANOS_PER_MILLI,
  extractRequestUrl,
  extractVerifyMarker,
  isNonEmptyString,
} from "./decode.ts";
import type { ReceivedSpan } from "./decode.ts";

/** @hime5 workers-tracing.trace-tree.unknown-start */
const UNKNOWN_START = 0n;

/** @hime5 workers-tracing.trace-tree.root-depth */
const ROOT_DEPTH = 1;

/** @hime5 workers-tracing.trace-tree.no-ancestors */
const NO_ANCESTORS = 0;

/** @hime5 workers-tracing.trace-tree.indent */
const INDENT = "  ";

/** @hime5 workers-tracing.trace-tree.marker-prefix */
const MARKER_PREFIX = `${MARKER}.`;

/** @hime5 workers-tracing.trace-tree.unread-value */
const UNREAD_VALUE = "";

/** @hime5 workers-tracing.trace-tree.walk-state */
interface WalkState {
  readonly parent: Option.Option<string>;
  readonly depth: number;
  readonly visited: ReadonlySet<string>;
}

const durationOf = ({ startTimeUnixNano, endTimeUnixNano, durationMs }: ReceivedSpan): string =>
  pipe(
    Option.all([
      Option.fromUndefinedOr(startTimeUnixNano),
      Option.fromUndefinedOr(endTimeUnixNano),
    ]),
    Option.map(([start, end]) => `${((end - start) / NANOS_PER_MILLI).toString()} ms`),
    Option.orElse(() =>
      pipe(
        Option.fromUndefinedOr(durationMs),
        Option.map((millis) => `${Math.round(millis).toString()} ms`),
      ),
    ),
    Option.getOrElse(() => "? ms"),
  );

const byStart = Order.mapInput(
  Order.BigInt,
  (span: ReceivedSpan) => span.startTimeUnixNano ?? UNKNOWN_START,
);

const parentIn =
  (spans: readonly ReceivedSpan[]) =>
  (span: ReceivedSpan): Option.Option<ReceivedSpan> =>
    pipe(
      spans,
      Arr.findFirst((other) => other.spanId === span.parentSpanId),
    );

const lineOf = (
  spans: readonly ReceivedSpan[],
  span: ReceivedSpan,
): Readonly<{ ancestors: ReadonlySet<ReceivedSpan>; end: Option.Option<ReceivedSpan> }> => {
  const ancestors = new Set<ReceivedSpan>();
  const parentOf = parentIn(spans);
  let current = parentOf(span);
  while (Option.isSome(current) && !ancestors.has(current.value)) {
    ancestors.add(current.value);
    current = parentOf(current.value);
  }
  return { ancestors, end: current };
};

const isRoot =
  (spans: readonly ReceivedSpan[]) =>
  (span: ReceivedSpan): boolean => {
    const { ancestors, end } = lineOf(spans, span);
    if (Option.isNone(end)) {
      return ancestors.size === NO_ANCESTORS;
    }
    return (
      ancestors.has(span) &&
      pipe(
        spans,
        Arr.findFirst((other) => ancestors.has(other)),
        Option.contains(span),
      )
    );
  };

const childrenOf = (spans: readonly ReceivedSpan[], state: WalkState): readonly ReceivedSpan[] => {
  const belongs = Option.match(state.parent, {
    onNone: () => isRoot(spans),
    onSome:
      (id) =>
      (span: ReceivedSpan): boolean =>
        span.parentSpanId === id && !state.visited.has(span.spanId),
  });
  return pipe(spans, Arr.filter(belongs), Arr.sortBy(byStart));
};

const lines = (spans: readonly ReceivedSpan[], state: WalkState): readonly string[] =>
  Arr.flatMap(childrenOf(spans, state), (span) => {
    const nextState: WalkState = {
      parent: Option.some(span.spanId),
      depth: state.depth + ROOT_DEPTH,
      visited: new Set([...state.visited, span.spanId]),
    };
    return [
      `${Str.repeat(state.depth)(INDENT)}${span.spanName} (${durationOf(span)})`,
      ...lines(spans, nextState),
    ];
  });

const renderTrace = ([traceId, members]: readonly [
  string,
  Arr.NonEmptyReadonlyArray<ReceivedSpan>,
]): string =>
  Arr.join(
    [
      `trace ${traceId} ${Arr.headNonEmpty(members).service ?? ""}`,
      ...lines(members, { parent: Option.none(), depth: ROOT_DEPTH, visited: new Set() }),
    ],
    "\n",
  );

const tracesOf = (
  spans: readonly ReceivedSpan[],
): Record<string, Arr.NonEmptyReadonlyArray<ReceivedSpan>> =>
  pipe(
    spans,
    Arr.groupBy(({ traceId }) => traceId),
  );

export const traceIdsOf = (spans: readonly ReceivedSpan[]): readonly string[] =>
  Rec.keys(tracesOf(spans));

export const render = (spans: readonly ReceivedSpan[]): string =>
  pipe(tracesOf(spans), Rec.toEntries, Arr.map(renderTrace), Arr.join("\n\n"));

const isSeenIn =
  (spans: readonly ReceivedSpan[]) =>
  (name: string): boolean =>
    pipe(
      spans,
      Arr.some((span) => span.spanName === name),
    );

const parseUrl = Option.liftThrowable((raw: string): URL => new URL(raw));

const requestOf = (url: string): Option.Option<string> =>
  pipe(
    parseUrl(url),
    Option.map(({ origin, pathname, searchParams }) => {
      const names = pipe(
        Arr.fromIterable(searchParams.keys()),
        Arr.map((name) => [name, UNREAD_VALUE]),
      );
      return `${origin}${pathname}?${new URLSearchParams(names).toString()}`;
    }),
  );

const markerFromUrl = (url: string): Option.Option<string> =>
  pipe(
    parseUrl(url),
    Option.flatMap(({ searchParams }) =>
      pipe(
        Arr.fromIterable(searchParams.keys()),
        Arr.findFirst(
          (key) => Str.startsWith(MARKER_PREFIX)(key) && key.length > MARKER_PREFIX.length,
        ),
      ),
    ),
  );

const nonEmptyOption = (value: string | undefined): Option.Option<string> =>
  Option.filter(Option.fromUndefinedOr(value), isNonEmptyString);

const startedBy = (url: string, explicitMarker?: string) => {
  const sent = requestOf(url);
  const wantedMarker = pipe(
    nonEmptyOption(explicitMarker),
    Option.orElse(() => markerFromUrl(url)),
  );
  return (span: ReceivedSpan): boolean => {
    const spanMarker = pipe(
      nonEmptyOption(span.verifyMarker),
      Option.orElse(() => extractVerifyMarker(span.attributes)),
    );
    const matchedByMarker = pipe(
      Option.zipWith(spanMarker, wantedMarker, (received, wanted) => received === wanted),
      Option.getOrElse(() => false),
    );
    if (matchedByMarker) {
      return true;
    }
    const spanUrl = pipe(
      nonEmptyOption(span.requestUrl),
      Option.orElse(() => extractRequestUrl(span.attributes)),
    );
    return pipe(
      spanUrl,
      Option.flatMap(requestOf),
      Option.zipWith(sent, (received, wanted) => received === wanted),
      Option.getOrElse(() => false),
    );
  };
};

export const traceOf =
  (url: string, verifyMarker?: string) =>
  (spans: readonly ReceivedSpan[]): readonly ReceivedSpan[] => {
    const traceIds = pipe(
      spans,
      Arr.filter(startedBy(url, verifyMarker)),
      Arr.map(({ traceId }) => traceId),
    );
    return pipe(
      spans,
      Arr.filter(({ traceId }) => Arr.contains(traceIds, traceId)),
    );
  };

export const missingOf =
  (expected: readonly string[]) =>
  (spans: readonly ReceivedSpan[]): readonly string[] => {
    const isMissing = Predicate.not(isSeenIn(spans));
    return pipe(expected, Arr.filter(isMissing));
  };
