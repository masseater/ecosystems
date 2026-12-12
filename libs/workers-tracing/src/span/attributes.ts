import {
  Array as Arr,
  Option,
  Predicate,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

import {
  FlatRequestUrl,
  LegacyHttpUrl,
  NestedRequestUrl,
  NestedVerifyHeader,
  StringArray,
  UnknownRecord,
} from "./otel-schema.ts";

/** @hime5 workers-tracing.attributes.trace-verify-header */
export const TRACE_VERIFY_HEADER = "x-trace-verify";

/** @hime5 workers-tracing.attributes.http-request-verify-header-attr */
const HTTP_REQUEST_VERIFY_HEADER_ATTR = `http.request.header.${TRACE_VERIFY_HEADER}`;

/** @hime5 workers-tracing.attributes.marker */
export const MARKER = "workers-traces";

/** @hime5 workers-tracing.attributes.marked */
const MARKED = "1";

/** @hime5 workers-tracing.attributes.id-radix */
const ID_RADIX = 36;

const decodeNestedRequestUrl = Schema.decodeUnknownOption(NestedRequestUrl);
const decodeFlatRequestUrl = Schema.decodeUnknownOption(FlatRequestUrl);
const decodeLegacyHttpUrl = Schema.decodeUnknownOption(LegacyHttpUrl);
const decodeNestedVerifyHeader = Schema.decodeUnknownOption(NestedVerifyHeader);
const decodeUnknownRecord = Schema.decodeUnknownOption(UnknownRecord);
const decodeStringArray = Schema.decodeUnknownOption(StringArray);

export const nonEmpty = (value: Option.Option<string>): Option.Option<string> =>
  pipe(value, Option.filter(Str.isNonEmpty));

export const firstSome = <Value>(values: readonly Option.Option<Value>[]): Option.Option<Value> =>
  pipe(values, Arr.getSomes, Arr.head);

const markerValueFrom = (value: unknown): Option.Option<string> => {
  if (typeof value === "string") {
    return nonEmpty(Option.some(value));
  }
  return pipe(
    decodeStringArray(value),
    Option.flatMap((items) =>
      firstSome(
        pipe(
          items,
          Arr.map((item) => nonEmpty(Option.some(item))),
        ),
      ),
    ),
  );
};

export const headerLookup = (
  headers: Readonly<Record<string, unknown>>,
  target: string,
): Option.Option<string> =>
  pipe(
    Rec.toEntries(headers),
    Arr.findFirst(([key]) => Str.toLowerCase(key) === target),
    Option.flatMap(([, value]) => markerValueFrom(value)),
  );

export const extractRequestUrl = (attributes: unknown): Option.Option<string> =>
  firstSome([
    pipe(
      decodeNestedRequestUrl(attributes),
      Option.map(({ url }) => url.full),
    ),
    pipe(
      decodeFlatRequestUrl(attributes),
      Option.map((record) => record["url.full"]),
    ),
    pipe(
      decodeLegacyHttpUrl(attributes),
      Option.map((record) => record["http.url"]),
    ),
  ]);

export const extractVerifyMarker = (attributes: unknown): Option.Option<string> => {
  const fromFlat = pipe(
    decodeUnknownRecord(attributes),
    Option.flatMap((record) =>
      firstSome([
        markerValueFrom(record[TRACE_VERIFY_HEADER]),
        markerValueFrom(record[HTTP_REQUEST_VERIFY_HEADER_ATTR]),
        markerValueFrom(record["verifyMarker"]),
        markerValueFrom(record["workers.verifyMarker"]),
      ]),
    ),
  );
  const fromNested = pipe(
    decodeNestedVerifyHeader(attributes),
    Option.flatMap(({ http }) => headerLookup(http.request.header, TRACE_VERIFY_HEADER)),
  );
  return pipe(
    fromFlat,
    Option.orElse(() => fromNested),
  );
};

export const verifyMarkerAt = (sentAt: number): string => `${MARKER}.${sentAt.toString(ID_RADIX)}`;

export const markedAt =
  (sentAt: number) =>
  (url: string): string => {
    const marked = new URL(url);
    marked.searchParams.set(verifyMarkerAt(sentAt), MARKED);
    return marked.href;
  };

export const isNonEmptyString = (value: string | undefined): value is string =>
  Predicate.isString(value) && Str.isNonEmpty(value);

/** @hime5 workers-tracing.attributes.nanos-per-milli */
export const NANOS_PER_MILLI = 1_000_000n;

export const optionalProp = <Value>(
  key: string,
  value: Option.Option<Value>,
): Record<string, Value> =>
  Option.match(value, {
    onNone: () => ({}),
    onSome: (present) => ({ [key]: present }),
  });
