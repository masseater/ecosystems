import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Predicate, Record as Rec, pipe } from "effect";
import { array, constantFrom, integer, record, string } from "fast-check";

import { TRACE_VERIFY_HEADER, markedAt, verifyMarkerAt } from "./decode.ts";
import type { ReceivedSpan } from "./decode.ts";
import { missingOf, render, traceIdsOf, traceOf } from "./trace-tree.ts";

/** @hime5 workers-tracing.test.trace-tree.runs */
const RUNS = 100;

/** @hime5 workers-tracing.test.trace-tree.one */
const ONE = 1;

/** @hime5 workers-tracing.test.trace-tree.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-tracing.test.trace-tree.authority */
const AUTHORITY = "libs/workers-tracing/AGENTS.md and masseater/masseater.dev#2310";

/** @hime5 workers-tracing.test.trace-tree.nanos-per-milli */
const NANOS_PER_MILLI = 1_000_000n;

/** @hime5 workers-tracing.test.trace-tree.token-chars */
const TOKEN_CHARS: readonly string[] = ["a", "b", "c", "d", "e", "f", "0", "1", "2", "3"];

/** @hime5 workers-tracing.test.trace-tree.token-arb */
const tokenArb = array(constantFrom(...TOKEN_CHARS), { minLength: 4, maxLength: 10 }).map((chars) =>
  Arr.join(chars, ""),
);

/** @hime5 workers-tracing.test.trace-tree.service-arb */
const serviceArb = constantFrom("web", "api", "portfolio", "mirucord", "task-cache");

/** @hime5 workers-tracing.test.trace-tree.span-name-arb */
const spanNameArb = constantFrom(
  "GET /",
  "POST /api",
  "d1_all",
  "kv.get",
  "invite.load",
  "auth.me",
);

/** @hime5 workers-tracing.test.trace-tree.check-spec */
type CheckSpec = readonly [checkpoint: string, law: string, expected: unknown];

const observedAt = (observations: readonly Observation[], checkpoint: string): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === checkpoint) {
      return entry.value;
    }
  }
  return { missingCheckpoint: checkpoint };
};

const verifyAll = (observations: readonly Observation[], specs: readonly CheckSpec[]): Verdict => {
  for (const [checkpoint, law, expected] of specs) {
    const violation = differs(checkpoint, law, observedAt(observations, checkpoint), expected);
    if (Predicate.isNotUndefined(violation)) {
      return violation;
    }
  }
  return pass;
};

/** @hime5 workers-tracing.test.trace-tree.tree-plan */
interface TreePlan {
  readonly traceId: string;
  readonly service: string;
  readonly rootDur: number;
  readonly earlyChildDur: number;
  readonly lateChildDur: number;
  readonly orphanDur: number;
  readonly baseMs: number;
  readonly earlyOffsetMs: number;
  readonly lateExtraMs: number;
  readonly orphanOffsetMs: number;
}

const toNano = (millis: number): bigint => BigInt(millis) * NANOS_PER_MILLI;

const buildTreeSpans = (plan: TreePlan): readonly ReceivedSpan[] => {
  const baseNano = toNano(plan.baseMs);
  const earlyNano = toNano(plan.baseMs + plan.earlyOffsetMs);
  const base = { service: plan.service, traceId: plan.traceId };
  return [
    {
      ...base,
      spanId: "late",
      parentSpanId: "root",
      spanName: "late_child",
      startTimeUnixNano: toNano(plan.baseMs + plan.earlyOffsetMs + plan.lateExtraMs),
      durationMs: plan.lateChildDur,
    },
    {
      ...base,
      spanId: "orphan",
      parentSpanId: "missing-parent",
      spanName: "orphan_root",
      startTimeUnixNano: toNano(plan.baseMs + plan.orphanOffsetMs),
      durationMs: plan.orphanDur,
    },
    {
      ...base,
      spanId: "root",
      spanName: "GET /",
      startTimeUnixNano: baseNano,
      endTimeUnixNano: baseNano + toNano(plan.rootDur),
    },
    {
      ...base,
      spanId: "early",
      parentSpanId: "root",
      spanName: "early_child",
      startTimeUnixNano: earlyNano,
      endTimeUnixNano: earlyNano + toNano(plan.earlyChildDur),
    },
  ];
};

oracleProperty({
  id: "workers-tracing.span.render-tree",
  owns: ["src/span/trace-tree.ts#render", "src/span/trace-tree.ts#traceIdsOf"],
  law: {
    statement:
      "render reconstructs parent-child nesting with 2-space indentation, treats spans with missing parents as orphan roots, orders siblings by start time, and traceIdsOf returns unique trace IDs.",
    authority: AUTHORITY,
    limits: "Evaluated on generated traces with a root, two ordered children, and an orphan root.",
  },
  histories: {
    arbitrary: record({
      traceId: tokenArb,
      service: serviceArb,
      rootDur: integer({ min: 10, max: 200 }),
      earlyChildDur: integer({ min: 1, max: 20 }),
      lateChildDur: integer({ min: 1, max: 20 }),
      orphanDur: integer({ min: 1, max: 50 }),
      baseMs: integer({ min: 1000, max: 50_000 }),
      earlyOffsetMs: integer({ min: 1, max: 10 }),
      lateExtraMs: integer({ min: 1, max: 20 }),
      orphanOffsetMs: integer({ min: 50, max: 100 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    rendered: Arr.join(
      [
        `trace ${plan.traceId} ${plan.service}`,
        `  GET / (${String(plan.rootDur)} ms)`,
        `    early_child (${String(plan.earlyChildDur)} ms)`,
        `    late_child (${String(plan.lateChildDur)} ms)`,
        `  orphan_root (${String(plan.orphanDur)} ms)`,
      ],
      "\n",
    ),
    traceIds: [plan.traceId],
  }),
  driver: (plan, observe) => {
    const spans = buildTreeSpans(plan);
    observe("rendered", render(spans));
    observe("traceIds", traceIdsOf(spans));
  },
  check: (_plan, observations, expected) =>
    verifyAll(observations, [
      ["rendered", "tree renders nesting, sibling order, and orphan roots", expected.rendered],
      ["traceIds", "traceIdsOf returns unique trace IDs", expected.traceIds],
    ]),
});

/** @hime5 workers-tracing.test.trace-tree.looped */
const LOOPED: readonly Readonly<{ parents: Readonly<Record<string, string>>; lines: string }>[] = [
  { parents: { one: "one" }, lines: "  one (? ms)" },
  { parents: { one: "two", two: "one" }, lines: "  one (? ms)\n    two (? ms)" },
  {
    parents: { one: "two", two: "three", three: "two" },
    lines: "  two (? ms)\n    one (? ms)\n    three (? ms)",
  },
];

const loopedSpans = (parents: Readonly<Record<string, string>>): readonly ReceivedSpan[] =>
  pipe(
    Rec.toEntries(parents),
    Arr.map(([spanId, parentSpanId]) => ({
      traceId: "t1",
      service: "web",
      spanId,
      parentSpanId,
      spanName: spanId,
    })),
  );

oracleProperty({
  id: "workers-tracing.span.render-loops",
  owns: ["src/span/trace-tree.ts#render"],
  law: {
    statement: "render prints every span once, also when spans name each other as the parent.",
    authority: AUTHORITY,
    limits: "Loops of one and two spans, and a span that hangs from a loop.",
  },
  histories: { enumerated: LOOPED },
  model: ({ lines }) => `trace t1 web\n${lines}`,
  driver: ({ parents }, observe) => {
    observe("rendered", render(loopedSpans(parents)));
  },
  check: (_plan, observations, expected) =>
    verifyAll(observations, [["rendered", "every span is printed once", expected]]),
});

/** @hime5 workers-tracing.test.trace-tree.selection-input */
interface SelectionInput {
  readonly baseUrl: string;
  readonly marker: string;
  readonly otherMarker: string;
  readonly page: number;
}

const buildSelectionSpans = ({
  baseUrl,
  marker,
  otherMarker,
  page,
}: SelectionInput): readonly ReceivedSpan[] => [
  {
    traceId: "t-header",
    spanId: "header-root",
    spanName: "GET /",
    attributes: { "http.request.header.x-trace-verify": marker },
  },
  { traceId: "t-header", spanId: "header-child", parentSpanId: "header-root", spanName: "d1_all" },
  {
    traceId: "t-redacted",
    spanId: "url-redacted-root",
    spanName: "GET /",
    attributes: { url: { full: `${baseUrl}&${marker}=REDACTED` } },
  },
  {
    traceId: "t-other-time",
    spanId: "other-time-root",
    spanName: "GET /",
    attributes: {
      url: { full: `${baseUrl}&${otherMarker}=1` },
      [TRACE_VERIFY_HEADER]: otherMarker,
    },
  },
  {
    traceId: "t-unmarked",
    spanId: "unmarked-root",
    spanName: "GET /",
    attributes: { url: { full: baseUrl } },
  },
  {
    traceId: "t-relative",
    spanId: "relative-root",
    spanName: "GET /",
    attributes: { url: { full: `/?page=${String(page)}&${marker}=1` } },
  },
];

oracleProperty({
  id: "workers-tracing.span.trace-of-verification",
  owns: ["src/span/trace-tree.ts#traceOf"],
  law: {
    statement:
      "traceOf selects traces matched by x-trace-verify header or marked URL even when query values are redacted, while rejecting other timestamps, unmarked URLs, and relative URLs.",
    authority: AUTHORITY,
    limits:
      "Evaluated on generated timestamps and trace sets with header, redacted-URL, mismatched, unmarked, and relative-URL spans.",
  },
  histories: {
    arbitrary: record({
      sentAt: integer({ min: 1_700_000_000_000, max: 1_900_000_000_000 }),
      page: integer({ min: 1, max: 99 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: () => ({
    selectedSpanIds: ["header-root", "header-child", "url-redacted-root"],
  }),
  driver: (plan, observe) => {
    const baseUrl = `https://example.com/?page=${String(plan.page)}`;
    const marker = verifyMarkerAt(plan.sentAt);
    const markedUrl = markedAt(plan.sentAt)(baseUrl);
    const otherMarker = verifyMarkerAt(plan.sentAt + ONE);
    const spans = buildSelectionSpans({ baseUrl, marker, otherMarker, page: plan.page });
    const selected = traceOf(markedUrl, marker)(spans);
    observe(
      "selectedSpanIds",
      pipe(
        selected,
        Arr.map((span) => span.spanId),
      ),
    );
  },
  check: (_plan, observations, expected) =>
    verifyAll(observations, [
      [
        "selectedSpanIds",
        "traceOf selects header-matched and redacted-URL-matched traces only",
        expected.selectedSpanIds,
      ],
    ]),
});

oracleProperty({
  id: "workers-tracing.span.missing-of",
  owns: ["src/span/trace-tree.ts#missingOf"],
  law: {
    statement:
      "missingOf returns every expected span name absent from spans in order, and returns empty when every expected span is present.",
    authority: AUTHORITY,
    limits: "Evaluated on generated lists of seen and expected span names.",
  },
  histories: {
    arbitrary: record({
      seen: array(spanNameArb, { minLength: 0, maxLength: 5 }),
      expected: array(spanNameArb, { minLength: 0, maxLength: 5 }),
      extraMissing: string({ minLength: 1, maxLength: 8 }),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => {
    const seenSet = new Set(plan.seen);
    const missingFromExpected = pipe(
      plan.expected,
      Arr.filter((name) => !seenSet.has(name)),
    );
    return {
      missing: missingFromExpected,
      withGuaranteedMissing: [...missingFromExpected, `absent.${plan.extraMissing}`],
      noneMissing: [],
    };
  },
  driver: (plan, observe) => {
    const spans: readonly ReceivedSpan[] = pipe(
      plan.seen,
      Arr.map((spanName, index) => ({
        traceId: "t1",
        spanId: `s-${String(index)}`,
        spanName,
      })),
    );
    const uniqueMissing = `absent.${plan.extraMissing}`;
    observe("missing", missingOf(plan.expected)(spans));
    observe("withGuaranteedMissing", missingOf([...plan.expected, uniqueMissing])(spans));
    observe("noneMissing", missingOf(plan.seen)(spans));
  },
  check: (_plan, observations, expected) =>
    verifyAll(observations, [
      ["missing", "missingOf reports expected span names absent from spans", expected.missing],
      [
        "withGuaranteedMissing",
        "missingOf includes absent span names in order",
        expected.withGuaranteedMissing,
      ],
      [
        "noneMissing",
        "missingOf returns empty when all expected spans are seen",
        expected.noneMissing,
      ],
    ]),
});
