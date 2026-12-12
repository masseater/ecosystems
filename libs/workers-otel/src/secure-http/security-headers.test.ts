import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Effect, Layer, String as Str } from "effect";
import { HttpRouter, HttpServerResponse } from "effect/http";
import { boolean, constantFrom, record } from "fast-check";

import { securityHeadersFor } from "./security-headers.ts";

/** @hime5 workers-otel.test.security-headers.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.security-headers.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.security-headers.one */
const ONE = 1;

/** @hime5 workers-otel.test.security-headers.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.security-headers.own-policy */
const OWN_POLICY = "default-src 'self'";

/** @hime5 workers-otel.test.security-headers.authority */
const AUTHORITY =
  "libs/workers-otel/src/secure-http/security-headers.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.security-headers.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.security-headers.route-arb */
const routeArb = record({
  path: constantFrom<"/plain" | "/own" | "/page" | "/missing" | "/broken">(
    "/plain",
    "/own",
    "/page",
    "/missing",
    "/broken",
  ),
  hasFrame: boolean(),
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

const headersOptionFor = (hasFrame: boolean): Readonly<{ frame?: readonly string[] }> => {
  if (hasFrame) {
    return { frame: ["https://embed.example"] };
  }
  return {};
};

oracleProperty({
  id: "workers-otel.secure-http.security-headers-for",
  owns: ["src/secure-http/security-headers.ts#securityHeadersFor"],
  law: {
    statement:
      "Every HTTP route response (including 404/500) receives nosniff, DENY, CORP same-origin, and CSP without overwriting route-owned headers; HTML pages receive full page CSP and COOP, plus COEP iff no frame sources are configured.",
    authority: AUTHORITY,
    limits: "Effect HttpRouter web handler execution.",
  },
  histories: {
    arbitrary: routeArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ path, hasFrame }) => ({
    xContentTypeOptions: "nosniff",
    xFrameOptions: "DENY",
    corp: "same-origin",
    hasCsp: true,
    ownPreserved: path === "/own",
    isHtmlPage: path === "/page",
    hasCoep: path === "/page" && !hasFrame,
    hasFrameDirective: path === "/page" && hasFrame,
  }),
  driver: ({ path, hasFrame }, observe) => {
    const ownResponse = HttpServerResponse.setHeader(
      HttpServerResponse.text("own"),
      "content-security-policy",
      OWN_POLICY,
    );
    const routes = Layer.mergeAll(
      HttpRouter.add("GET", "/plain", HttpServerResponse.text("plain")),
      HttpRouter.add("GET", "/own", ownResponse),
      HttpRouter.add("GET", "/page", HttpServerResponse.html("<html><body>page</body></html>")),
      HttpRouter.add("GET", "/broken", Effect.die("broken")),
      securityHeadersFor(headersOptionFor(hasFrame)),
    );
    return Effect.acquireUseRelease(
      Effect.sync(() => HttpRouter.toWebHandler(routes, { disableLogger: true })),
      ({ handler }) =>
        Effect.promise(() => handler(new Request(`http://localhost${path}`))).pipe(
          Effect.andThen((response) =>
            Effect.sync(() => {
              const csp = response.headers.get("content-security-policy") ?? "";
              observe("summary", {
                xContentTypeOptions: response.headers.get("x-content-type-options"),
                xFrameOptions: response.headers.get("x-frame-options"),
                corp: response.headers.get("cross-origin-resource-policy"),
                hasCsp: csp.length > ZERO,
                ownPreserved: csp === OWN_POLICY,
                isHtmlPage: response.headers.get("cross-origin-opener-policy") === "same-origin",
                hasCoep: response.headers.has("cross-origin-embedder-policy"),
                hasFrameDirective: Str.includes("frame-src https://embed.example")(csp),
              });
            }),
          ),
        ),
      ({ dispose }) => Effect.promise(dispose),
    ).pipe(Effect.runPromise);
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "HTTP middleware applies security headers correctly",
      expected,
    }),
});
