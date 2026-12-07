import { Array as Arr, Option, Record as Rec, Schema, pipe } from "effect";

/** Schema of one OTLP attribute: a key and its typed value. */
const KeyValue = Schema.Struct({
  key: Schema.String,
  value: Schema.Record(Schema.String, Schema.Unknown),
});

/** Schema of an OTLP typed value, an object with one field named after the value's type. */
export const AnyValue = Schema.Record(Schema.String, Schema.Unknown);

/** Schema of the optional attribute list of OTLP resources, scopes and spans. */
export const Attributes = KeyValue.pipe(Schema.Array, Schema.optional);

/** Schema of the OTLP resource that describes the exporting service. */
export const Resource = Schema.Struct({ attributes: Attributes });

/** Schema of the OTLP instrumentation scope that produced telemetry. */
export const Scope = Schema.Struct({ name: Schema.optional(Schema.String) });

/** Schema of an OTLP timestamp in nanoseconds, sent as a string or a number. */
export const UnixNano = Schema.Union([Schema.String, Schema.Finite]);

/** Unwraps the plain value from an OTLP typed value. */
export const valueOf = (value: typeof AnyValue.Type): unknown =>
  Option.getOrUndefined(Arr.head(Rec.values(value)));

/** Turns an OTLP attribute list into a plain record of keys and values. */
export const flatten = (attributes: typeof Attributes.Type): Readonly<Record<string, unknown>> =>
  Rec.fromEntries(
    pipe(
      attributes ?? [],
      Arr.map(({ key, value }) => [key, valueOf(value)] as const),
    ),
  );

/** Reads the service name from an OTLP resource's attributes. */
export const serviceOf = (resource: typeof Resource.Type | undefined): unknown =>
  pipe(
    Option.fromNullishOr(resource),
    Option.map(({ attributes }) => flatten(attributes)["service.name"]),
    Option.getOrUndefined,
  );

/** Reads the instrumentation scope's name, if it has one. */
export const scopeNameOf = (scope: typeof Scope.Type | undefined): string | undefined =>
  pipe(
    Option.fromNullishOr(scope),
    Option.flatMap(({ name }) => Option.fromNullishOr(name)),
    Option.getOrUndefined,
  );
