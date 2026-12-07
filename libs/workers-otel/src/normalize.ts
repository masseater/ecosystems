import type { JsonObject, JsonValue } from "@bufbuild/protobuf";
import { Array, Option, Predicate, Record, Result, identity, pipe } from "effect";
import { Base64, Hex } from "effect/encoding";

/** Converts one OTLP JSON value at a known field into its readable form. */
type Reader = (value: JsonValue) => JsonValue;

/** Tells whether a JSON value is an object. */
const isObject = (value: JsonValue): value is JsonObject => Predicate.isObject(value);

/** Tells whether a JSON value is an array. */
const isList = (value: JsonValue): value is JsonValue[] => Array.isArray(value);

/** Reads a JSON value as an array, treating anything else as empty. */
const listOf = (value: JsonValue): readonly JsonValue[] =>
  Option.getOrElse(Option.liftPredicate(value, isList), () => []);

/** Reads a field of a JSON object, giving null when the value is not an object or lacks it. */
const fieldOf =
  (name: string) =>
  (value: JsonValue): JsonValue =>
    pipe(Option.liftPredicate(value, isObject), Option.flatMap(Record.get(name)), Option.getOrNull);

/** Applies a text conversion only to string values and passes others through. */
const whenString =
  (convert: (text: string) => string) =>
  (value: JsonValue): JsonValue =>
    Option.match(Option.liftPredicate(value, Predicate.isString), {
      onSome: convert,
      onNone: () => value,
    });

/** Reads a field with the converter registered for its key, or with the fallback when none is. */
const readAs =
  (readers: Readonly<Record<string, Reader>>, fallback: Reader) =>
  (inner: JsonValue, key: string): JsonValue =>
    Option.match(Record.get(readers, key), {
      onSome: (read) => read(inner),
      onNone: () => fallback(inner),
    });

/**
 * Walks an OTLP JSON document and applies the converters registered for particular keys wherever
 * those keys appear.
 */
const mapTree =
  (readers: Readonly<Record<string, Reader>>) =>
  (value: JsonValue): JsonValue => {
    const walk = (node: JsonValue): JsonValue =>
      Option.match(Option.liftPredicate(node, isList), {
        onSome: Array.map(walk),
        onNone: () =>
          Option.match(Option.liftPredicate(node, isObject), {
            onNone: () => node,
            onSome: Record.map(readAs(readers, walk)),
          }),
      });
    return walk(value);
  };

/** Reads the key of an OTLP key-value pair, empty when it has none. */
const keyOf = (pair: JsonValue): string =>
  pipe(
    fieldOf("key")(pair),
    Option.liftPredicate(Predicate.isString),
    Option.getOrElse(() => ""),
  );

/** Turns an OTLP list of key-value pairs into a plain object. */
const kvlist =
  (read: Reader) =>
  (values: JsonValue): JsonObject =>
    pipe(
      listOf(values),
      Array.map((pair) => [keyOf(pair), read(fieldOf("value")(pair))] as const),
      Record.fromEntries,
    );

/**
 * Unwraps an OTLP AnyValue into the plain JSON value it holds, converting integers, arrays and
 * nested key-value lists.
 */
const anyValue = (value: JsonValue): JsonValue => {
  const readers: Readonly<Record<string, Reader>> = {
    intValue: Number,
    arrayValue: (inner) => pipe(listOf(fieldOf("values")(inner)), Array.map(anyValue)),
    kvlistValue: (inner) => kvlist(anyValue)(fieldOf("values")(inner)),
  };
  return pipe(
    Option.liftPredicate(value, isObject),
    Option.flatMap((object) => Array.head(Record.toEntries(object))),
    Option.map(([kind, inner]) => readAs(readers, identity)(inner, kind)),
    Option.getOrNull,
  );
};

/** Turns OTLP attributes into a plain object of plain values. */
const attributes = kvlist(anyValue);

/**
 * Converts text from one binary encoding to another, keeping the text unchanged when it does not
 * decode.
 */
const reencode =
  (
    decode: (text: string) => Result.Result<Uint8Array, unknown>,
    encode: (bytes: Uint8Array) => string,
  ) =>
  (text: string): string =>
    Result.match(decode(text), { onSuccess: encode, onFailure: () => text });

/** Converts a base64 trace or span id into hex. */
const toHex = whenString(reencode(Base64.decode, Hex.encode));

/** Converts a hex trace or span id into base64. */
const toBase64 = whenString(reencode(Hex.decode, Base64.encode));

/** Applies one converter to the trace, span and parent span ids. */
const idsAs = (convert: Reader): Readonly<Record<string, Reader>> => ({
  traceId: convert,
  spanId: convert,
  parentSpanId: convert,
});

/**
 * Makes exported OTLP JSON comparable in tests: hex ids, and attributes and bodies as plain values.
 */
export const normalize = mapTree({ ...idsAs(toHex), attributes, body: anyValue });

/** Turns hex trace and span ids back into the base64 that OTLP JSON over protobuf expects. */
export const hexIdsToBase64 = mapTree(idsAs(toBase64));

/**
 * OTLP span kind names in enum order, so numeric kinds can be shown by name.
 * @hime5 workers-otel.normalize.span-kinds
 */
const SPAN_KINDS = [
  "SPAN_KIND_UNSPECIFIED",
  "SPAN_KIND_INTERNAL",
  "SPAN_KIND_SERVER",
  "SPAN_KIND_CLIENT",
  "SPAN_KIND_PRODUCER",
  "SPAN_KIND_CONSUMER",
];

/**
 * OTLP span status code names in enum order, so numeric codes can be shown by name.
 * @hime5 workers-otel.normalize.status-codes
 */
const STATUS_CODES = ["STATUS_CODE_UNSET", "STATUS_CODE_OK", "STATUS_CODE_ERROR"];

/** Replaces a numeric enum value with its name, keeping values outside the list. */
const enumOf =
  (names: readonly string[]) =>
  (value: JsonValue): JsonValue =>
    pipe(
      Option.liftPredicate(value, Predicate.isNumber),
      Option.flatMap((index) => Array.get(names, index)),
      Option.getOrElse(() => value),
    );

/**
 * Makes OTLP JSON readable: attributes and bodies as plain values, and span kinds and status codes
 * by name.
 */
export const normalizeOtlpJson = mapTree({
  attributes,
  body: anyValue,
  kind: enumOf(SPAN_KINDS),
  code: enumOf(STATUS_CODES),
});
