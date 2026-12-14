import { it } from "@effect/vitest";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { describe, expect } from "vite-plus/test";

import { failWith } from "#/errors.ts";
import type { RenderError } from "#/errors.ts";
import type { Theme } from "#/figure/index.ts";

import { renderFigure } from "./render.ts";

/** @hime5 tako.test.skill-tasks.decoder */
const decoder = new TextDecoder();

/** @hime5 tako.test.skill-tasks.dark-background */
const DARK_BACKGROUND = 'fill="#14181c"';

/** @hime5 tako.test.skill-tasks.shape */
const SHAPE = 'class="typst-shape"';

/** @hime5 tako.test.skill-tasks.tag-end */
const TAG_END = "/>";

/** @hime5 tako.test.skill-tasks.default-page */
const DEFAULT_PAGE = 'data-page-height="842"';

/** @hime5 tako.test.skill-tasks.icon */
const ICON = 'class="typst-image"';

/** @hime5 tako.test.skill-tasks.admission-nodes */
const ADMISSION_NODES = 6;

/** @hime5 tako.test.skill-tasks.sequential */
const SEQUENTIAL = { concurrency: 1 } as const;

/** @hime5 tako.test.skill-tasks.problem */
const PROBLEM = {
  render: "does not render",
  page: "the page is not sized to the figure",
  background: "the dark figure has no dark background",
  icons: "a node has no icon",
} as const;

type Problem = (typeof PROBLEM)[keyof typeof PROBLEM];

const admission = (name: string): string =>
  new URL(`../tests/skills/draw-infographic/${name}.typ`, import.meta.url).pathname;

const svgOf = (file: string, theme: Theme): Effect.Effect<string, RenderError> =>
  Effect.tryPromise({
    try: () => renderFigure({ file, theme, format: "svg" }),
    catch: failWith,
  }).pipe(Effect.map((bytes) => decoder.decode(bytes)));

const pageBackground = (svg: string): string =>
  pipe(
    Str.split(SHAPE)(svg),
    Arr.tail,
    Option.flatMap(Arr.head),
    Option.map((rest) => Arr.headNonEmpty(Str.split(TAG_END)(rest))),
    Option.getOrElse(() => ""),
  );

/** @hime5 tako.test.skill-tasks.svgs */
interface Svgs {
  readonly light: string;
  readonly dark: string;
}

/** @hime5 tako.test.skill-tasks.checks */
const CHECKS: readonly { readonly problem: Problem; readonly fails: (svgs: Svgs) => boolean }[] = [
  { problem: PROBLEM.page, fails: ({ light }) => Str.includes(DEFAULT_PAGE)(light) },
  {
    problem: PROBLEM.background,
    fails: ({ dark }) => !Str.includes(DARK_BACKGROUND)(pageBackground(dark)),
  },
  {
    problem: PROBLEM.icons,
    fails: ({ light }) => Arr.length(Str.split(ICON)(light)) <= ADMISSION_NODES,
  },
];

const problemsOf = (svgs: Svgs): readonly Problem[] =>
  pipe(
    CHECKS,
    Arr.filter((check) => check.fails(svgs)),
    Arr.map((check) => check.problem),
  );

const grade = (name: string): Effect.Effect<readonly Problem[]> =>
  Effect.all(
    { light: svgOf(admission(name), "light"), dark: svgOf(admission(name), "dark") },
    SEQUENTIAL,
  ).pipe(
    Effect.match({
      onFailure: (): readonly Problem[] => [PROBLEM.render],
      onSuccess: problemsOf,
    }),
  );

describe("skill task: draw-infographic", () => {
  it.effect("the admission figure written as the skill says meets the task", () =>
    Effect.gen(function* correctAdmission() {
      const problems = yield* grade("correct");

      expect(problems).toStrictEqual([]);
    }),
  );

  it.effect("a one-node branch without its trailing comma does not render", () =>
    Effect.gen(function* missingComma() {
      const problems = yield* grade("missing-comma");

      expect(problems).toStrictEqual([PROBLEM.render]);
    }),
  );

  it.effect("a dollar sign that is not escaped does not render", () =>
    Effect.gen(function* unescapedDollar() {
      const problems = yield* grade("unescaped-dollar");

      expect(problems).toStrictEqual([PROBLEM.render]);
    }),
  );

  it.effect("a figure without the figure show rule keeps an A4 page with no dark background", () =>
    Effect.gen(function* noShow() {
      const problems = yield* grade("no-show");

      expect(problems).toStrictEqual([PROBLEM.page, PROBLEM.background]);
    }),
  );
});
