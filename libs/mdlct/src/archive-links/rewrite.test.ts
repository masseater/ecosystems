import { differs, oracleProperty, pass } from "@tanstack/oracles";
import type { Observation } from "@tanstack/oracles";
import { Array as Arr, pipe } from "effect";
import { array, boolean, constantFrom, record } from "fast-check";

import { snapshotUrlOf, withSnapshots } from "./rewrite.ts";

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

/** @hime5 mdlct.test.rewrite.first-page */
const FIRST_PAGE = "https://example.com/article";

/** @hime5 mdlct.test.rewrite.second-page */
const SECOND_PAGE = "https://example.com/other?q=1";

/** @hime5 mdlct.test.rewrite.timestamp */
const TIMESTAMP = "20260101000000";

/** @hime5 mdlct.test.rewrite.shape */
type Shape = "link" | "autolink" | "bare" | "archived" | "longer" | "prose";

/** @hime5 mdlct.test.rewrite.piece */
interface Piece {
  readonly shape: Shape;
  readonly page: string;
}

/** @hime5 mdlct.test.rewrite.plan */
interface Plan {
  readonly pieces: readonly Piece[];
  readonly hasFirst: boolean;
  readonly hasSecond: boolean;
}

const observedResult = (observations: readonly Observation[]): unknown => {
  for (const entry of observations) {
    if (entry.checkpoint === RESULT) {
      return entry.value;
    }
  }
  return { missingCheckpoint: RESULT };
};

const archivedUrl = (page: string): string => `https://web.archive.org/web/${TIMESTAMP}/${page}`;

const isSaved = (plan: Plan, page: string): boolean =>
  (page === FIRST_PAGE && plan.hasFirst) || (page === SECOND_PAGE && plan.hasSecond);

/** @hime5 mdlct.test.rewrite.written */
const WRITTEN: Readonly<Record<Shape, (page: string, target: string) => string>> = {
  link: (_page, target) => `[page](${target})`,
  autolink: (_page, target) => `<${target}>`,
  bare: (_page, target) => target,
  archived: (page) => `<${archivedUrl(page)}>`,
  longer: (page) => `<${page}/more>`,
  prose: () => "prose",
};

const documentOf = (plan: Plan, targetOf: (page: string) => string): string =>
  pipe(
    plan.pieces,
    Arr.map(({ shape, page }) => `- ${WRITTEN[shape](page, targetOf(page))}\n`),
    Arr.join(""),
  );

const savedPage = (plan: Plan, page: string): string => {
  if (isSaved(plan, page)) {
    return archivedUrl(page);
  }
  return page;
};

/** @hime5 mdlct.test.rewrite.piece-arbitrary */
const piece = record({
  shape: constantFrom<Shape[]>("link", "autolink", "bare", "archived", "longer", "prose"),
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
      "withSnapshots points every link, autolink and bare URL of a saved page at its archived copy, and leaves archived copies, longer URLs, unsaved pages and prose as they are.",
    authority: AUTHORITY,
    limits: "Evaluated on lists of up to 8 lines over two pages, each saved or not.",
  },
  histories: {
    arbitrary: record({ pieces, hasFirst: boolean(), hasSecond: boolean() }),
    runs: RUNS,
    fixedSeeds: FIXED_SEEDS,
  },
  model: (plan: Plan) => documentOf(plan, (page) => savedPage(plan, page)),
  driver: (plan: Plan, observe) => {
    const saved = pipe(
      [FIRST_PAGE, SECOND_PAGE],
      Arr.filter((page) => isSaved(plan, page)),
      Arr.map((page) => [page, snapshotUrlOf(page, TIMESTAMP)] as const),
    );
    const document = documentOf(plan, (page) => page);
    observe(RESULT, withSnapshots(document, new Map(saved)));
  },
  check: (_plan, observations, expected) =>
    differs(RESULT, "links to saved pages are rewritten", observedResult(observations), expected) ??
    pass,
});
