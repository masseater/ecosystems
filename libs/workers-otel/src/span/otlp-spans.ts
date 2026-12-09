import { Array as Arr, Effect, Option, Schema, pipe } from "effect";

import { Attributes, Resource, Scope, UnixNano, flatten, scopeNameOf, serviceOf } from "#/otlp.ts";

const taggedError = Schema.TaggedError;

export class UnreadableBody extends taggedError<
  UnreadableBody,
  { readonly brand: unique symbol }
>()("UnreadableBody", { message: Schema.String }) {}

/** @hime5 workers-otel.otlp-spans.span */
const Span = Schema.Struct({
  traceId: Schema.String,
  spanId: Schema.String,
  parentSpanId: Schema.optional(Schema.String),
  name: Schema.String,
  startTimeUnixNano: Schema.optional(UnixNano),
  endTimeUnixNano: Schema.optional(UnixNano),
  attributes: Attributes,
});

/** @hime5 workers-otel.otlp-spans.scope-spans */
const ScopeSpans = Schema.Struct({
  scope: Schema.optional(Scope),
  spans: Schema.Array(Span),
});

/** @hime5 workers-otel.otlp-spans.resource-spans */
export const ResourceSpans = Schema.Struct({
  resource: Schema.optional(Resource),
  scopeSpans: Schema.Array(ScopeSpans),
});

/** @hime5 workers-otel.otlp-spans.trace-request */
export const TraceRequest = Schema.Struct({ resourceSpans: Schema.Array(ResourceSpans) });

/** @hime5 workers-otel.otlp-spans.received-span */
type ReceivedSpan = Readonly<{
  service: unknown;
  scope: string | undefined;
  span: typeof Span.Type;
}>;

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

export const bodyOf = (request: Request): Promise<unknown> =>
  pipe(
    Option.fromNullishOr(request.body),
    Option.filter(() => request.headers.get("content-encoding") === "gzip"),
    Option.match({
      onNone: () => request.json(),
      onSome: (body) => new Response(body.pipeThrough(new DecompressionStream("gzip"))).json(),
    }),
  );

export const logTraceRequest = ({ resourceSpans }: typeof TraceRequest.Type): Effect.Effect<void> =>
  Effect.forEach(pipe(resourceSpans, Arr.flatMap(spansOf)), logSpan, {
    concurrency: 1,
    discard: true,
  });

export const traceRequestOf =
  (service: string) =>
  ({ resourceSpans }: typeof TraceRequest.Type): typeof TraceRequest.Type => ({
    resourceSpans: pipe(
      resourceSpans,
      Arr.filter(({ resource }) => serviceOf(resource) === service),
    ),
  });

export const spanCount = ({ resourceSpans }: typeof TraceRequest.Type): number =>
  pipe(
    resourceSpans,
    Arr.flatMap(({ scopeSpans }) => scopeSpans),
    Arr.flatMap(({ spans }) => spans),
    Arr.length,
  );
