import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation, Verdict } from "@tanstack/oracles";
import { Array as Arr, Effect, Exit, String as Str, pipe } from "effect";
import { integer, record, string } from "fast-check";

import {
  headerLines,
  headersFileFor,
  inlineScriptHashes,
  inlineStyleHashes,
  pageSlug,
} from "./static.ts";
import type { PageHeaders } from "./static.ts";

/** @hime5 workers-otel.test.static.runs */
const RUNS = 100;

/** @hime5 workers-otel.test.static.zero */
const ZERO = 0;

/** @hime5 workers-otel.test.static.one */
const ONE = 1;

/** @hime5 workers-otel.test.static.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 workers-otel.test.static.most-pages */
const MOST_PAGES = 98;

/** @hime5 workers-otel.test.static.authority */
const AUTHORITY =
  "libs/workers-otel/src/write-static-headers/static.ts and masseater/masseater.dev#2281 Section 4";

/** @hime5 workers-otel.test.static.field-check */
interface FieldCheck {
  readonly observations: readonly Observation[];
  readonly checkpoint: string;
  readonly law: string;
  readonly expected: unknown;
}

/** @hime5 workers-otel.test.static.case-arb */
const caseArb = record({
  pageCount: integer({ min: 0, max: 100 }),
  scriptBody: string({ minLength: 1, maxLength: 24 }),
  styleBody: string({ minLength: 1, maxLength: 24 }),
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

const pagesOf = (count: number): readonly PageHeaders[] => {
  if (count === ZERO) {
    return [];
  }
  return pipe(
    Arr.range(ONE, count),
    Arr.map((index) => ({
      path: `/page/${index}/`,
      headers: { "Content-Security-Policy": `sha256-${index}` },
    })),
  );
};

oracleProperty({
  id: "workers-otel.write-static-headers.static-helpers",
  owns: [
    "src/write-static-headers/static.ts#headerLines",
    "src/write-static-headers/static.ts#headersFileFor",
    "src/write-static-headers/static.ts#inlineScriptHashes",
    "src/write-static-headers/static.ts#inlineStyleHashes",
    "src/write-static-headers/static.ts#pageSlug",
  ],
  law: {
    statement:
      "headerLines indents headers by 2 spaces, headersFileFor enforces Cloudflare's 100-rule limit (max 98 page rules with 2 global rules), inline hash extractors hash inline tags, and pageSlug strips index.html.",
    authority: AUTHORITY,
    limits: "Static site HTML snippets and Cloudflare Pages _headers rule limits.",
  },
  histories: {
    arbitrary: caseArb,
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: ({ pageCount }) => ({
    indented: ["  X-Frame-Options: DENY"],
    accepted: pageCount <= MOST_PAGES,
    scriptHashCount: ONE,
    styleHashCount: ONE,
    slug: "work/",
  }),
  driver: ({ pageCount, scriptBody, styleBody }, observe) =>
    Effect.gen(function* checkStatic() {
      const indented = headerLines({ "X-Frame-Options": "DENY" });
      const render = headersFileFor(["/assets/*"]);
      const exit = yield* Effect.exit(
        Effect.try({
          try: () =>
            render({
              documentHeaders: { "Content-Security-Policy": "default-src 'self'" },
              pages: pagesOf(pageCount),
            }),
          catch: () => "too-many-rules",
        }),
      );
      const html = `<script>${scriptBody}</script><style>${styleBody}</style>`;
      const scriptHashes = yield* inlineScriptHashes(html);
      const styleHashes = yield* inlineStyleHashes(html);
      const slug = pageSlug("work/index.html");
      const accepted = Exit.isSuccess(exit) && Str.endsWith("\n")(exit.value);
      observe("summary", {
        indented,
        accepted,
        scriptHashCount: scriptHashes.length,
        styleHashCount: styleHashes.length,
        slug,
      });
    }).pipe(Effect.runPromise),
  check: (_plan, observations, expected) =>
    checkField({
      observations,
      checkpoint: "summary",
      law: "static headers helpers satisfy formatting, hashing, and rule-limit laws",
      expected,
    }),
});
