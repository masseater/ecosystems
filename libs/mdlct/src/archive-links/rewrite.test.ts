import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, pipe } from "effect";
import { array, boolean, constantFrom, record } from "fast-check";

import { withSnapshots } from "./rewrite.ts";

/** @hime5 mdlct.test.rewrite.runs */
const RUNS = 100;

/** @hime5 mdlct.test.rewrite.one */
const ONE = 1;

/** @hime5 mdlct.test.rewrite.fixed-seeds */
const FIXED_SEEDS: readonly number[] = [ONE];

/** @hime5 mdlct.test.rewrite.authority */
const AUTHORITY = "libs/mdlct/README.md, the command that archives links";

/** @hime5 mdlct.test.rewrite.result */
const RESULT = "result";

/** @hime5 mdlct.test.rewrite.page */
interface Page {
  readonly url: string;
  readonly escaped: string;
}

/** @hime5 mdlct.test.rewrite.first-page */
const FIRST_PAGE: Page = {
  url: "https://example.com/article",
  escaped: "https://example.com/article",
};

/** @hime5 mdlct.test.rewrite.second-page */
const SECOND_PAGE: Page = {
  url: "https://example.com/other?q=$&r=$1",
  escaped: "https://example.com/other?q=$&amp;r=$1",
};

/** @hime5 mdlct.test.rewrite.timestamp */
const TIMESTAMP = "20260101000000";

/** @hime5 mdlct.test.rewrite.archive */
const ARCHIVE = `https://web.archive.org/web/${TIMESTAMP}/`;

/** @hime5 mdlct.test.rewrite.byte-order-mark */
const BYTE_ORDER_MARK = "\uFEFF";

/** @hime5 mdlct.test.rewrite.link-shape */
type LinkShape = "link" | "titled" | "autolink" | "reference" | "footnote";

/** @hime5 mdlct.test.rewrite.other-shape */
type OtherShape = "archived" | "longer" | "inside" | "bare" | "code" | "fence" | "prose";

/** @hime5 mdlct.test.rewrite.piece */
interface Piece {
  readonly shape: LinkShape | OtherShape;
  readonly page: Page;
}

/** @hime5 mdlct.test.rewrite.plan */
interface Plan {
  readonly pieces: readonly Piece[];
  readonly hasFirst: boolean;
  readonly hasSecond: boolean;
  readonly hasMark: boolean;
}

/** @hime5 mdlct.test.rewrite.target */
interface Target {
  readonly page: Page;
  readonly before: string;
  readonly label: number;
}

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

const isSaved = (plan: Plan, page: Page): boolean =>
  (page.url === FIRST_PAGE.url && plan.hasFirst) ||
  (page.url === SECOND_PAGE.url && plan.hasSecond);

/** @hime5 mdlct.test.rewrite.written */
const WRITTEN: Readonly<Record<Piece["shape"], (target: Target) => string>> = {
  link: ({ page, before }) => `[page](${before}${page.escaped})`,
  titled: ({ page, before }) => `[page](<${before}${page.escaped}> "${page.escaped}")`,
  autolink: ({ page, before }) => `<${before}${page.url}>`,
  reference: ({ page, before, label }) =>
    `[page][r${label}]\n- [r${label}]: ${before}${page.escaped}`,
  footnote: ({ page, before, label }) => `[^f${label}]: [page](${before}${page.escaped})`,
  archived: ({ page }) => `<${ARCHIVE}${page.url}>`,
  longer: ({ page }) => `<${page.url}/more>`,
  inside: ({ page }) => `<https://example.org/?to=${page.url}>`,
  bare: ({ page }) => page.url,
  code: ({ page }) => `\`${page.url}\``,
  fence: ({ page }) => `~~~\n  ${page.url}\n  ~~~`,
  prose: () => "prose",
};

const documentOf = (plan: Plan, beforeOf: (page: Page) => string): string => {
  const body = pipe(
    plan.pieces,
    Arr.map(({ shape, page }, label) => {
      const text = WRITTEN[shape]({ page, before: beforeOf(page), label });
      return `- ${text}\n`;
    }),
    Arr.join(""),
  );
  if (plan.hasMark) {
    return `${BYTE_ORDER_MARK}${body}`;
  }
  return body;
};

const archiveBefore =
  (plan: Plan) =>
  (page: Page): string => {
    if (isSaved(plan, page)) {
      return ARCHIVE;
    }
    return "";
  };

/** @hime5 mdlct.test.rewrite.piece-arbitrary */
const piece = record({
  shape: constantFrom<Piece["shape"][]>(
    "link",
    "titled",
    "autolink",
    "reference",
    "footnote",
    "archived",
    "longer",
    "inside",
    "bare",
    "code",
    "fence",
    "prose",
  ),
  page: constantFrom(FIRST_PAGE, SECOND_PAGE),
});

/** @hime5 mdlct.test.rewrite.pieces-arbitrary */
const pieces = array(piece, { maxLength: 8 });

oracleProperty({
  id: "mdlct.rewrite.with-snapshots",
  owns: [
    "src/archive-links/rewrite.ts#withSnapshots",
    "src/archive-links/rewrite.ts#snapshotUrlOf",
  ],
  law: {
    statement:
      "withSnapshots points every link to a saved page at its archived copy, however the link is written, and changes no other character: archived copies, longer URLs, URLs inside other URLs, unsaved pages, bare URLs, code and prose stay as they are.",
    authority: AUTHORITY,
    limits:
      "Evaluated on lists of up to 8 lines over two pages, each saved or not, with and without a byte order mark.",
  },
  histories: {
    arbitrary: record({
      pieces,
      hasFirst: boolean(),
      hasSecond: boolean(),
      hasMark: boolean(),
    }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan: Plan) => documentOf(plan, archiveBefore(plan)),
  driver: (plan: Plan, observe) => {
    const saved = pipe(
      [FIRST_PAGE, SECOND_PAGE],
      Arr.filter((page) => isSaved(plan, page)),
      Arr.map(({ url }) => [url, TIMESTAMP] as const),
    );
    const document = documentOf(plan, () => "");
    observe(RESULT, withSnapshots(document, new Map(saved)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "links to saved pages are rewritten", observedResult(observations), expected) ??
    pass,
});
