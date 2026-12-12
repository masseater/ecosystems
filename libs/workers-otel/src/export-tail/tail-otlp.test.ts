import type { TailStream } from "@cloudflare/workers-types/index.ts";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, DateTime, Option, pipe } from "effect";
import { Hex } from "effect/encoding";
import { boolean, integer, record, string } from "fast-check";

import { invocationOf } from "./tail-events.ts";
import type { TailEvent } from "./tail-events.ts";
import { tracesOf } from "./tail-otlp.ts";

/** @hime5 workers-otel.test.tail-otlp.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.tail-otlp.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.tail-otlp.one */
const ONE = 1;

/** @hime5 workers-otel.test.tail-otlp.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.tail-otlp.trace-id */
const TRACE_ID = "0af7651916cd43dd8448eb211c80319c";

/** @hime5 workers-otel.test.tail-otlp.span-id */
const SPAN_ID = "b7ad6b7169203331";

/** @hime5 workers-otel.test.tail-otlp.linked-trace-id */
const LINKED_TRACE_ID = "4bf92f3577b34da6a3ce929d0e0e4736";

/** @hime5 workers-otel.test.tail-otlp.linked-span-id */
const LINKED_SPAN_ID = "00f067aa0ba902b7";

/** @hime5 workers-otel.test.tail-otlp.at */
const AT = DateTime.toDateUtc(DateTime.makeUnsafe(ZERO));

/** @hime5 workers-otel.test.tail-otlp.authority */
const AUTHORITY =
  "libs/workers-otel/src/export-tail/tail-otlp.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.tail-otlp.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.tail-otlp.plan */
interface LinkPlan {
  readonly reason: string;
  readonly droppedAttributesCount: number;
  readonly includeNullArrayItem: boolean;
}

/** @hime5 workers-otel.test.tail-otlp.link-arb */
const linkArb = record({
  reason: string({ minLength: 1, maxLength: 16 }),
  droppedAttributesCount: integer({ min: 0, max: 10 }),
  includeNullArrayItem: boolean(),
});

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const checkField = ({ observations, checkpoint, law, expected }: FieldCheck): Verdict =>
  differs(checkpoint, law, observedAt(observations, checkpoint), expected) ?? pass;

const secondCase = (includeNullArrayItem: boolean): string => {
  if (includeNullArrayItem) {
    return "unset";
  }
  return "stringValue";
};

const secondElement = (includeNullArrayItem: boolean): string | null => {
  if (includeNullArrayItem) {
    return Option.getOrNull(Option.none<string>());
  }
  return "second";
};

const buildTailEvents = ({
  reason,
  droppedAttributesCount,
  includeNullArrayItem,
}: LinkPlan): readonly TailEvent[] => {
  const parent: TailStream.SpanContext = { traceId: TRACE_ID };
  const own: TailStream.SpanContext = { traceId: TRACE_ID, spanId: SPAN_ID };
  const onset: TailStream.Onset = {
    type: "onset",
    spanId: SPAN_ID,
    executionModel: "stateless",
    info: { type: "fetch", method: "GET", url: "https://example.com/", headers: [] },
  };
  const spanLinks: TailStream.SpanLinks = {
    type: "spanLinks",
    links: [
      {
        context: { traceId: LINKED_TRACE_ID, spanId: LINKED_SPAN_ID, traceFlags: ONE },
        attributes: [
          { name: "link.reason", value: reason },
          { name: "link.tags", value: ["first", secondElement(includeNullArrayItem)] },
        ],
        droppedAttributesCount,
      },
    ],
  };
  const outcome: TailStream.Outcome = { type: "outcome", outcome: "ok", cpuTime: 0, wallTime: 0 };
  return pipe(
    [
      [parent, onset],
      [own, spanLinks],
      [own, outcome],
    ] as const,
    Arr.map(([spanContext, event], sequence): TailEvent => ({
      invocationId: "invocation",
      spanContext,
      timestamp: AT,
      sequence,
      event,
    })),
  );
};

const secondArrayCaseOf = (
  first: Option.Option<
    ReturnType<
      typeof tracesOf
    >["resourceSpans"][number]["scopeSpans"][number]["spans"][number]["links"][number]
  >,
): string =>
  pipe(
    first,
    Option.flatMap((link) => Arr.findFirst(link.attributes, (attr) => attr.key === "link.tags")),
    Option.flatMap((attr) => Option.fromUndefinedOr(attr.value)),
    Option.map((anyVal) => anyVal.value),
    Option.filter((val) => val.case === "arrayValue"),
    Option.flatMap((val) => Arr.get(val.value.values, ONE)),
    Option.flatMap((item) => Option.fromUndefinedOr(item.value.case)),
    Option.getOrElse(() => "unset"),
  );

const summarizeLinks = (plan: LinkPlan): Readonly<Record<string, unknown>> => {
  const invocation = invocationOf("worker")(buildTailEvents(plan));
  const links = pipe(
    tracesOf(invocation).resourceSpans,
    Arr.flatMap((resource) => resource.scopeSpans),
    Arr.flatMap((scope) => scope.spans),
    Arr.flatMap((span) => span.links),
  );
  const first = Arr.head(links);
  const reasonValue = pipe(
    first,
    Option.flatMap((link) => Arr.findFirst(link.attributes, (attr) => attr.key === "link.reason")),
    Option.flatMap((attr) => Option.fromUndefinedOr(attr.value)),
    Option.map((anyVal) => anyVal.value),
    Option.filter((val) => val.case === "stringValue"),
    Option.map((val) => val.value),
    Option.getOrElse(() => ""),
  );
  return {
    traceId: pipe(
      first,
      Option.map((link) => Hex.encode(link.traceId)),
      Option.getOrElse(() => ""),
    ),
    spanId: pipe(
      first,
      Option.map((link) => Hex.encode(link.spanId)),
      Option.getOrElse(() => ""),
    ),
    flags: pipe(
      first,
      Option.map((link) => link.flags),
      Option.getOrElse(() => ZERO),
    ),
    droppedAttributesCount: pipe(
      first,
      Option.map((link) => link.droppedAttributesCount),
      Option.getOrElse(() => ZERO),
    ),
    reason: reasonValue,
    secondArrayCase: secondArrayCaseOf(first),
  };
};

oracleProperty({
  id: "workers-otel.export-tail.traces-of-links",
  owns: ["src/export-tail/tail-otlp.ts#tracesOf"],
  law: {
    statement:
      "TailStream spanLinks preserve linked traceId, spanId, traceFlags, droppedAttributesCount, string attributes, and map null array elements to unset AnyValue.",
    authority: AUTHORITY,
    limits: "Well-formed TailStream onset/spanLinks/outcome sequence.",
  },
  histories: {
    arbitrary: linkArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ reason, droppedAttributesCount, includeNullArrayItem }) => ({
    traceId: LINKED_TRACE_ID,
    spanId: LINKED_SPAN_ID,
    flags: ONE,
    droppedAttributesCount,
    reason,
    secondArrayCase: secondCase(includeNullArrayItem),
  }),
  driver: (plan, observe) => {
    observe("summary", summarizeLinks(plan));
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "converted OTLP span link matches tail stream",
      expected,
    }),
});
