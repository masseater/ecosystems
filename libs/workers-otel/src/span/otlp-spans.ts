import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { Attributes, Resource, Scope, UnixNano, flatten, scopeNameOf, serviceOf } from "#/otlp.ts";

/** Local alias of the tagged error constructor of Schema. */
const taggedError = Schema.TaggedError;

export class UnreadableBody extends taggedError<
  UnreadableBody,
  { readonly brand: unique symbol }
>()("UnreadableBody", { message: Schema.String }) {}

/** Schema of one span in an OTLP JSON export. */
const Span = Schema.Struct({
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: Schema.optional(Schema.String),
  name: Schema.String,
  startTimeUnixNano: Schema.optional(UnixNano),
  endTimeUnixNano: Schema.optional(UnixNano),
  attributes: Attributes,
});

/** Schema of the spans one instrumentation scope exported. */
const ScopeSpans = Schema.Struct({
  scope: Schema.optional(Scope),
  spans: Schema.Array(Span),
});

/** Schema of the spans one service resource exported, grouped by scope. */
export const ResourceSpans = Schema.Struct({
  resource: Schema.optional(Resource),
  scopeSpans: Schema.Array(ScopeSpans),
});

/** Schema of the body of an OTLP JSON trace export. */
export const TraceRequest = Schema.Struct({ resourceSpans: Schema.Array(ResourceSpans) });

/** A received span with the service and scope that exported it. */
type ReceivedSpan = Readonly<{
  service: unknown;
  scope: string | undefined;
  span: typeof Span.Type;
}>;

/** Lists the spans of a resource with the service and scope of each. */
const spansOf = (resourceSpans: typeof ResourceSpans.Type): readonly ReceivedSpan[] =>
  pipe(
    resourceSpans.scopeSpans,
    Arr.flatMap(({ scope, spans }) =>
      pipe(
        spans,
        Arr.map((span) => ({
          service: serviceOf(resourceSpans.resource),
          scope: scopeNameOf(scope),
          span,
        })),
      ),
    ),
  );

/** Writes one received span to the log with its identifiers, timing and attributes. */
const logSpan = ({ service, scope, span }: ReceivedSpan): Effect.Effect<void> =>
  Effect.logInfo("otlp.span").pipe(
    Effect.annotateLogs({
      service,
      scope,
      traceId: span.traceId,
      spanId: span.spanId,
      parentSpanId: span.parentSpanId,
      spanName: span.name,
      startTimeUnixNano: span.startTimeUnixNano,
      endTimeUnixNano: span.endTimeUnixNano,
      attributes: flatten(span.attributes),
    }),
  );

/** Reads the JSON body of an export, unzipping it when it was sent with gzip encoding. */
export const bodyOf = (request: Request): Promise<unknown> =>
  pipe(
    Option.fromNullishOr(request.body),
    Option.filter(() => request.headers.get("content-encoding") === "gzip"),
    Option.match({
      onNone: () => request.json(),
      onSome: (body) => new Response(body.pipeThrough(new DecompressionStream("gzip"))).json(),
    }),
  );

/** Writes every span of a trace export to the log, one at a time. */
export const logTraceRequest = ({ resourceSpans }: typeof TraceRequest.Type): Effect.Effect<void> =>
  Effect.forEach(pipe(resourceSpans, Arr.flatMap(spansOf)), logSpan, {
    concurrency: 1,
    discard: true,
  });

/** Keeps only the resources of a trace export that one service sent. */
export const traceRequestOf =
  (service: string) =>
  ({ resourceSpans }: typeof TraceRequest.Type): typeof TraceRequest.Type => ({
    resourceSpans: pipe(
      resourceSpans,
      Arr.filter(({ resource }) => serviceOf(resource) === service),
    ),
  });

/** Counts the spans in a trace export across all resources and scopes. */
export const spanCount = ({ resourceSpans }: typeof TraceRequest.Type): number =>
  pipe(
    resourceSpans,
    Arr.flatMap(({ scopeSpans }) => scopeSpans),
    Arr.flatMap(({ spans }) => spans),
    Arr.length,
  );
