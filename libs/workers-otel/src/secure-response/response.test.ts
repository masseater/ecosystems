import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Effect } from "effect";
import { boolean, constantFrom, record, string } from "fast-check";

import { securedResponse } from "./response.ts";

/** @hime5 workers-otel.test.response.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.response.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.response.one */
const ONE = 1;

/** @hime5 workers-otel.test.response.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.response.created */
const CREATED = 201;

/** @hime5 workers-otel.test.response.found */
const FOUND = 302;

/** @hime5 workers-otel.test.response.callback */
const CALLBACK = "https://site.example/callback";

/** @hime5 workers-otel.test.response.authority */
const AUTHORITY =
  "libs/workers-otel/src/secure-response/response.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.response.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.response.kind */
type ResponseKind = "mutable" | "immutable" | "redirect" | "with-own";

/** @hime5 workers-otel.test.response.case-arb */
const caseArb = record({
  kind: constantFrom<ResponseKind>("mutable", "immutable", "redirect", "with-own"),
  body: string({ minLength: 0, maxLength: 24 }),
  withCookie: boolean(),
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

const expectedStatus = (kind: string): number => {
  if (kind === "redirect") {
    return FOUND;
  }
  return CREATED;
};

const expectedBody = (kind: string, body: string): string => {
  if (kind === "redirect") {
    return "";
  }
  return body;
};

const expectedFrame = (kind: string): string => {
  if (kind === "with-own") {
    return "SAMEORIGIN";
  }
  return "DENY";
};

const expectedCookieCount = (kind: string, withCookie: boolean): number => {
  if (kind !== "redirect" && kind !== "immutable" && withCookie) {
    return ONE;
  }
  return ZERO;
};

const makeHeaders = (kind: ResponseKind, withCookie: boolean): Headers => {
  const headers = new Headers();
  if (kind === "with-own") {
    headers.set("X-Frame-Options", "SAMEORIGIN");
  }
  if (kind !== "immutable" && withCookie) {
    headers.append("Set-Cookie", "session=a; Path=/");
  }
  return headers;
};

const buildResponse = (kind: ResponseKind, body: string, withCookie: boolean): Response => {
  if (kind === "redirect") {
    return Response.redirect(CALLBACK, FOUND);
  }
  const response = new Response(body, { status: CREATED, headers: makeHeaders(kind, withCookie) });
  if (kind === "immutable") {
    Object.defineProperty(response, "headers", { value: Response.error().headers });
  }
  return response;
};

oracleProperty({
  id: "workers-otel.secure-response.secured-response",
  owns: ["src/secure-response/response.ts#securedResponse"],
  law: {
    statement:
      "securedResponse attaches the 6 server headers without COOP/COEP/CORP, preserves existing headers, mutates mutable responses in place, and rebuilds immutable/redirect responses preserving status, Location, Set-Cookie, and body.",
    authority: AUTHORITY,
    limits: "Standard Fetch API Response objects.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ kind, body, withCookie }) => ({
    status: expectedStatus(kind),
    body: expectedBody(kind, body),
    hasNoCrossOriginHeaders: true,
    hasNosniff: true,
    xFrameOptions: expectedFrame(kind),
    sameReference: kind === "mutable" || kind === "with-own",
    cookieCount: expectedCookieCount(kind, withCookie),
  }),
  driver: ({ kind, body, withCookie }, observe) =>
    Effect.gen(function* runSecured() {
      const original = buildResponse(kind, body, withCookie);
      const out = yield* Effect.promise(() => securedResponse(() => original));
      const outBody = yield* Effect.promise(() => out.text());
      observe("summary", {
        status: out.status,
        body: outBody,
        hasNoCrossOriginHeaders:
          !out.headers.has("cross-origin-opener-policy") &&
          !out.headers.has("cross-origin-embedder-policy") &&
          !out.headers.has("cross-origin-resource-policy"),
        hasNosniff: out.headers.get("x-content-type-options") === "nosniff",
        xFrameOptions: out.headers.get("x-frame-options"),
        sameReference: out === original,
        cookieCount: out.headers.getSetCookie().length,
      });
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "securedResponse preserves semantics and adds headers",
      expected,
    }),
});
