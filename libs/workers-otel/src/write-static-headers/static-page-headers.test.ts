import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Exit, Option, String as Str, pipe } from "effect";
import { boolean, constant, constantFrom, oneof, record } from "fast-check";

import { bundleHeaders } from "./static-page-headers.ts";

/** @hime5 workers-otel.test.static-page-headers.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.static-page-headers.one */
const ONE = 1;

/** @hime5 workers-otel.test.static-page-headers.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.static-page-headers.many-styles */
const MANY_STYLES = 50;

/** @hime5 workers-otel.test.static-page-headers.style-html */
const STYLE_HTML = "<style>a{color:red}</style>";

/** @hime5 workers-otel.test.static-page-headers.default-policy */
const DEFAULT_POLICY =
  "  Permissions-Policy: camera=(), geolocation=(), microphone=(), payment=(), usb=()";

/** @hime5 workers-otel.test.static-page-headers.authority */
const AUTHORITY =
  "libs/workers-otel/src/write-static-headers/static-page-headers.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.static-page-headers.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.static-page-headers.home-arb */
const homeArb = oneof(
  constant(Option.none<string>()),
  constantFrom("site").map((value) => Option.some(value)),
);

/** @hime5 workers-otel.test.static-page-headers.case-arb */
const caseArb = record({
  home: homeArb,
  exceedLimit: boolean(),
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

const prefixFor = (home: Option.Option<string>): string =>
  Option.match(home, { onNone: () => "", onSome: (value) => `/${value}` });

const assetsDirFor = (home: Option.Option<string>): string =>
  Option.match(home, { onNone: () => "assets", onSome: (value) => `${value}/assets` });

const pagesFor = (
  home: Option.Option<string>,
  exceedLimit: boolean,
): readonly Readonly<{ fileName: string; html: string }>[] => {
  if (exceedLimit) {
    return [
      {
        fileName: "index.html",
        html: pipe(
          Arr.makeBy(MANY_STYLES, (index) => `<style>a${index}{color:red}</style>`),
          Arr.join(""),
        ),
      },
    ];
  }
  return Option.match(home, {
    onNone: () => [
      { fileName: "index.html", html: STYLE_HTML },
      { fileName: "work/index.html", html: STYLE_HTML },
    ],
    onSome: (dir) => [
      { fileName: `${dir}/index.html`, html: STYLE_HTML },
      { fileName: `${dir}/work/index.html`, html: STYLE_HTML },
    ],
  });
};

const isRouteLine = Str.startsWith("/");
const isPermissionLine = Str.startsWith("  Permissions-Policy:");

oracleProperty({
  id: "workers-otel.write-static-headers.bundle-headers",
  owns: ["src/write-static-headers/static-page-headers.ts#bundleHeaders"],
  law: {
    statement:
      "bundleHeaders produces one rule for every path, exact home rules and prefix nested/asset rules, overrides Permissions-Policy per configured page, and fails with RangeError when a CSP header line exceeds Cloudflare's 2,000-char limit.",
    authority: AUTHORITY,
    limits: "Static HTML bundle pages and Cloudflare Pages _headers limits.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ home, exceedLimit }) => {
    if (exceedLimit) {
      return { rejected: true };
    }
    const prefix = prefixFor(home);
    return {
      rejected: false,
      routes: ["/*", `${prefix}/`, `${prefix}/work/*`, `${prefix}/assets/*`],
      permissions: [
        DEFAULT_POLICY,
        DEFAULT_POLICY,
        "  Permissions-Policy: camera=(self)",
        DEFAULT_POLICY,
      ],
    };
  },
  driver: ({ home, exceedLimit }, observe) => {
    const options = {
      assetsDir: assetsDirFor(home),
      scriptSources: {},
      permissions: { work: "camera=(self)", "site/work": "camera=(self)" },
      headTags: [],
      ...Option.match(home, { onNone: () => ({}), onSome: (value) => ({ home: value }) }),
    };
    return bundleHeaders(options)(pagesFor(home, exceedLimit)).pipe(
      Effect.exit,
      Effect.andThen((exit) =>
        Effect.sync(() => {
          if (Exit.isFailure(exit)) {
            observe("summary", { rejected: true });
            return;
          }
          const lines = Str.split("\n")(exit.value);
          observe("summary", {
            rejected: false,
            routes: pipe(lines, Arr.filter(isRouteLine)),
            permissions: pipe(lines, Arr.filter(isPermissionLine)),
          });
        }),
      ),
      Effect.runPromise,
    );
  },
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "generated _headers rules match specification",
      expected,
    }),
});
