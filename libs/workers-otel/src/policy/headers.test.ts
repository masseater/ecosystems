import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Option, Record as Rec, String as Str, pipe } from "effect";
import { boolean, constant, constantFrom, oneof, record } from "fast-check";

import { EMBEDDED_VIDEO_SOURCES, contentSecurityPolicy, serverPageHeaders } from "./headers.ts";

/** @hime5 workers-otel.test.headers.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.headers.one */
const ONE = 1;

/** @hime5 workers-otel.test.headers.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.headers.authority */
const AUTHORITY =
  "libs/workers-otel/src/policy/headers.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.headers.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.headers.policy-plan */
interface PolicyPlan {
  readonly hasFont: boolean;
  readonly hasFrame: boolean;
  readonly hasConnect: boolean;
  readonly hasImage: boolean;
  readonly hasStyle: boolean;
  readonly hasWorker: boolean;
  readonly report: Option.Option<string>;
  readonly speculationRules: Option.Option<string>;
}

/** @hime5 workers-otel.test.headers.report-arb */
const reportArb = oneof(
  constant(Option.none<string>()),
  constantFrom("/_reports", "/_csp").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.headers.speculation-arb */
const speculationArb = oneof(
  constant(Option.none<string>()),
  constantFrom("/_speculation-rules").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.headers.policy-arb */
const policyArb = record({
  hasFont: boolean(),
  hasFrame: boolean(),
  hasConnect: boolean(),
  hasImage: boolean(),
  hasStyle: boolean(),
  hasWorker: boolean(),
  report: reportArb,
  speculationRules: speculationArb,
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

const whenFlag = <Value>(flag: boolean, value: Value): Option.Option<Value> => {
  if (flag) {
    return Option.some(value);
  }
  return Option.none();
};

const buildCsp = (plan: PolicyPlan): string =>
  contentSecurityPolicy({
    script: [],
    style: Option.getOrElse(whenFlag(plan.hasStyle, ["'sha256-abc'"]), (): readonly string[] => []),
    ...Option.match(whenFlag(plan.hasFont, ["https://fonts.example"]), {
      onNone: () => ({}),
      onSome: (font) => ({ font }),
    }),
    ...Option.match(whenFlag(plan.hasFrame, ["https://player.example"]), {
      onNone: () => ({}),
      onSome: (frame) => ({ frame }),
    }),
    ...Option.match(whenFlag(plan.hasConnect, ["https://api.example"]), {
      onNone: () => ({}),
      onSome: (connect) => ({ connect }),
    }),
  });

const buildHeaders = (plan: PolicyPlan): Readonly<Record<string, string>> =>
  serverPageHeaders({
    ...Option.match(whenFlag(plan.hasFont, ["data:"]), {
      onNone: () => ({}),
      onSome: (font) => ({ font }),
    }),
    ...Option.match(whenFlag(plan.hasFrame, ["https://embed.example"]), {
      onNone: () => ({}),
      onSome: (frame) => ({ frame }),
    }),
    ...Option.match(whenFlag(plan.hasImage, ["https://i.example"]), {
      onNone: () => ({}),
      onSome: (image) => ({ image }),
    }),
    ...Option.match(whenFlag(plan.hasStyle, ["'sha256-abc'"]), {
      onNone: () => ({}),
      onSome: (style) => ({ style }),
    }),
    ...Option.match(whenFlag(plan.hasWorker, ["blob:"]), {
      onNone: () => ({}),
      onSome: (worker) => ({ worker }),
    }),
    ...Option.match(plan.report, { onNone: () => ({}), onSome: (report) => ({ report }) }),
    ...Option.match(plan.speculationRules, {
      onNone: () => ({}),
      onSome: (speculationRules) => ({ speculationRules }),
    }),
  });

oracleProperty({
  id: "workers-otel.policy.headers",
  owns: ["src/policy/headers.ts#contentSecurityPolicy", "src/policy/headers.ts#serverPageHeaders"],
  law: {
    statement:
      "Optional CSP directives appear iff configured, frame sources drop COEP while preserving COOP same-origin, report adds Reporting-Endpoints/Report-To/NEL/report-to, and speculationRules adds Speculation-Rules without altering CSP.",
    authority: AUTHORITY,
    limits: "Valid origin/source strings and path-relative report/speculation endpoints.",
  },
  histories: {
    arbitrary: policyArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan) => ({
    hasFontSrc: plan.hasFont,
    hasFrameSrc: plan.hasFrame,
    hasConnectSource: plan.hasConnect,
    hasCoep: !plan.hasFrame,
    coop: "same-origin",
    hasReportHeaders: Option.isSome(plan.report),
    hasSpeculationHeader: Option.isSome(plan.speculationRules),
    embeddedVideoHasFrames: true,
  }),
  driver: (plan, observe) => {
    const csp = buildCsp(plan);
    const headers = buildHeaders(plan);
    const headerCsp = headers["Content-Security-Policy"] ?? "";
    const videoPolicy = serverPageHeaders(EMBEDDED_VIDEO_SOURCES)["Content-Security-Policy"] ?? "";
    observe("summary", {
      hasFontSrc: pipe(csp, Str.includes("; font-src 'self' https://fonts.example; ")),
      hasFrameSrc: pipe(csp, Str.includes("; frame-src https://player.example; ")),
      hasConnectSource: pipe(csp, Str.includes("https://api.example")),
      hasCoep: Rec.has(headers, "Cross-Origin-Embedder-Policy"),
      coop: headers["Cross-Origin-Opener-Policy"],
      hasReportHeaders:
        Rec.has(headers, "Reporting-Endpoints") &&
        Rec.has(headers, "Report-To") &&
        Rec.has(headers, "NEL") &&
        pipe(headerCsp, Str.includes("; report-to default")),
      hasSpeculationHeader:
        Rec.has(headers, "Speculation-Rules") && !pipe(headerCsp, Str.includes("speculation")),
      embeddedVideoHasFrames:
        pipe(
          videoPolicy,
          Str.includes("frame-src https://embed.nicovideo.jp https://www.youtube-nocookie.com"),
        ) && pipe(videoPolicy, Str.includes("https://i.ytimg.com https://nicovideo.cdn.nimg.jp")),
    });
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "security header directives match policy inputs",
      expected,
    }),
});
