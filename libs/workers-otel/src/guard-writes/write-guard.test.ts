import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Option, String as Str, pipe } from "effect";
import { constant, constantFrom, oneof, record } from "fast-check";

import { writesFromAnotherSite, writesWithoutJson } from "./write-guard.ts";

/** @hime5 workers-otel.test.write-guard.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.write-guard.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.write-guard.one */
const ONE = 1;

/** @hime5 workers-otel.test.write-guard.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.write-guard.site */
const SITE = "https://site.example";

/** @hime5 workers-otel.test.write-guard.authority */
const AUTHORITY =
  "libs/workers-otel/src/guard-writes/write-guard.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.write-guard.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.write-guard.safe-methods */
const SAFE_METHODS: ReadonlySet<string> = new Set(["GET", "HEAD", "OPTIONS"]);

/** @hime5 workers-otel.test.write-guard.origin-arb */
const originArb = oneof(
  constant(Option.none<string>()),
  constantFrom(
    SITE,
    "https://evil.example",
    "null",
    "http://site.example",
    "https://site.example:8443",
    "https://sub.site.example",
  ).map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.write-guard.content-type-arb */
const contentTypeArb = oneof(
  constant(Option.none<string>()),
  constantFrom(
    "application/json",
    "Application/JSON",
    "application/json; charset=utf-8",
    "application/json;charset=utf-8",
    "application/json ; charset=utf-8",
    "text/plain",
    "application/x-www-form-urlencoded",
    "multipart/form-data; boundary=x",
    "application/jsonp",
    "application/json-patch+json",
  ).map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.write-guard.request-arb */
const requestArb = record({
  method: constantFrom("GET", "HEAD", "OPTIONS", "POST", "PUT", "PATCH", "DELETE"),
  origin: originArb,
  contentType: contentTypeArb,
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

const isJsonMediaType = (header: Option.Option<string>): boolean =>
  Option.exists(header, (value) => {
    const semi = pipe(value, Str.indexOf(";"));
    const raw = Option.match(semi, {
      onNone: () => value,
      onSome: (index) => Str.slice(ZERO, index)(value),
    });
    return Str.toLowerCase(Str.trim(raw)) === "application/json";
  });

oracleProperty({
  id: "workers-otel.guard-writes.write-guards",
  owns: [
    "src/guard-writes/write-guard.ts#writesFromAnotherSite",
    "src/guard-writes/write-guard.ts#writesWithoutJson",
  ],
  law: {
    statement:
      "Safe methods (GET/HEAD/OPTIONS) are never blocked; write methods are blocked by writesFromAnotherSite iff Origin is present and !== request origin, and by writesWithoutJson iff Content-Type media type is not application/json.",
    authority: AUTHORITY,
    limits: "Standard HTTP Request with Origin and Content-Type headers.",
  },
  histories: {
    arbitrary: requestArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ method, origin, contentType }) => {
    const isSafe = SAFE_METHODS.has(method);
    return {
      crossSite: !isSafe && Option.exists(origin, (value) => value !== SITE),
      nonJson: !isSafe && !isJsonMediaType(contentType),
    };
  },
  driver: ({ method, origin, contentType }, observe) => {
    const headers: Record<string, string> = {};
    if (Option.isSome(origin)) {
      headers["origin"] = origin.value;
    }
    if (Option.isSome(contentType)) {
      headers["content-type"] = contentType.value;
    }
    const request = new Request(`${SITE}/api`, { method, headers });
    observe("guards", {
      crossSite: writesFromAnotherSite(request),
      nonJson: writesWithoutJson(request),
    });
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "guards",
      law: "write guards match origin and JSON media type rules",
      expected,
    }),
});
