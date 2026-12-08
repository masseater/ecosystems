import type { MessageShape } from "@bufbuild/protobuf";
import type { TailStream } from "@cloudflare/workers-types/index.ts";
import { Array as Arr, DateTime, Option, pipe } from "effect";
import { Hex } from "effect/encoding";
import { expect, test } from "vite-plus/test";

import type { Span_LinkSchema } from "#/otlp-proto/index.ts";

import { invocationOf } from "./tail-events.ts";
import type { TailEvent } from "./tail-events.ts";
import { tracesOf } from "./tail-otlp.ts";

/** @hime5 workers-otel.test.tail-otlp.trace-id */
const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

/** @hime5 workers-otel.test.tail-otlp.span-id */
const SPAN_ID = "b7ad6b7169203331";

/** @hime5 workers-otel.test.tail-otlp.linked-trace-id */
const LINKED_TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

/** @hime5 workers-otel.test.tail-otlp.linked-span-id */
const LINKED_SPAN_ID = "00f067aa0ba902b7";

/** @hime5 workers-otel.test.tail-otlp.sampled */
const SAMPLED = 1;

/** @hime5 workers-otel.test.tail-otlp.dropped */
const DROPPED = 2;

/** @hime5 workers-otel.test.tail-otlp.epoch */
const EPOCH = 0;

/** @hime5 workers-otel.test.tail-otlp.at */
const AT = DateTime.toDateUtc(DateTime.makeUnsafe(EPOCH));

/** @hime5 workers-otel.test.tail-otlp.parent-context */
const parent: TailStream.SpanContext = { traceId: TRACE_ID };

/** @hime5 workers-otel.test.tail-otlp.own-context */
const own: TailStream.SpanContext = { traceId: TRACE_ID, spanId: SPAN_ID };

/** @hime5 workers-otel.test.tail-otlp.onset */
const onset: TailStream.Onset = {
  type: "onset",
  spanId: SPAN_ID,
  executionModel: "stateless",
  info: { type: "fetch", method: "GET", url: "https://example.com/", headers: [] },
};

const linksWith = (attributes: readonly TailStream.Attribute[]): TailStream.SpanLinks => ({
  type: "spanLinks",
  links: [
    {
      context: { traceId: LINKED_TRACE_ID, spanId: LINKED_SPAN_ID, traceFlags: SAMPLED },
      attributes: [...attributes],
      droppedAttributesCount: DROPPED,
    },
  ],
});

/** @hime5 workers-otel.test.tail-otlp.outcome */
const outcome: TailStream.Outcome = { type: "outcome", outcome: "ok", cpuTime: 0, wallTime: 0 };

const linkedOf = (
  attributes: readonly TailStream.Attribute[],
): readonly MessageShape<typeof Span_LinkSchema>[] => {
  const stream: readonly (readonly [TailStream.SpanContext, TailStream.EventType])[] = [
    [parent, onset],
    [own, linksWith(attributes)],
    [own, outcome],
  ];
  const events = pipe(
    stream,
    Arr.map(([spanContext, event], sequence): TailEvent => ({
      invocationId: "invocation",
      spanContext,
      timestamp: AT,
      sequence,
      event,
    })),
  );

  return pipe(
    tracesOf(invocationOf("worker")(events)).resourceSpans,
    Arr.flatMap((resource) => resource.scopeSpans),
    Arr.flatMap((scope) => scope.spans),
    Arr.flatMap((span) => span.links),
  );
};

test("a Worker span carries the links that the tail stream adds to it", () => {
  const linked = pipe(
    linkedOf([{ name: "link.reason", value: "queue" }]),
    Arr.map((link) => ({
      traceId: Hex.encode(link.traceId),
      spanId: Hex.encode(link.spanId),
      flags: link.flags,
      attributes: link.attributes,
      droppedAttributesCount: link.droppedAttributesCount,
    })),
  );

  expect(linked).toMatchObject([
    {
      traceId: LINKED_TRACE_ID,
      spanId: LINKED_SPAN_ID,
      flags: SAMPLED,
      attributes: [
        { key: "link.reason", value: { value: { case: "stringValue", value: "queue" } } },
      ],
      droppedAttributesCount: DROPPED,
    },
  ]);
});

test("a null element of an array attribute becomes an empty value", () => {
  const missing = Option.getOrNull(Option.none<string>());
  const unset = Option.getOrUndefined(Option.none<string>());

  expect(linkedOf([{ name: "link.tags", value: ["first", missing] }])).toMatchObject([
    {
      attributes: [
        {
          key: "link.tags",
          value: {
            value: {
              case: "arrayValue",
              value: {
                values: [
                  { value: { case: "stringValue", value: "first" } },
                  { value: { case: unset } },
                ],
              },
            },
          },
        },
      ],
    },
  ]);
});
