import { Array as Arr, Match, Predicate, Record as Rec, String as Str, pipe } from "effect";

import type { Figure } from "#/vocabulary/index.ts";

/** @hime5 tako.typst.argument-names */
const ARGUMENT_NAMES: Readonly<Record<string, string>> = {
  yesLabel: "yes-label",
  noLabel: "no-label",
  xAxis: "x-axis",
  yAxis: "y-axis",
};

/** @hime5 tako.typst.backslash */
const BACKSLASH = "\u005C";

const quoted = (text: string): string => {
  const escaped = pipe(
    text,
    Str.replaceAll(BACKSLASH, `${BACKSLASH}${BACKSLASH}`),
    Str.replaceAll('"', `${BACKSLASH}"`),
    Str.replaceAll("\n", `${BACKSLASH}n`),
  );
  return `"${escaped}"`;
};

const sequenceOf = (items: readonly string[]): string => {
  const written = pipe(
    items,
    Arr.map((item) => `${item},`),
    Arr.join(" "),
  );
  return `(${written})`;
};

export const literalOf = (value: unknown): string => {
  if (Predicate.isString(value)) {
    return quoted(value);
  }
  if (Predicate.isNumber(value) || Predicate.isBoolean(value)) {
    return String(value);
  }
  if (Arr.isArray(value)) {
    return sequenceOf(pipe(value, Arr.map(literalOf)));
  }
  if (Predicate.isReadonlyObject(value)) {
    const entries = pipe(
      Rec.toEntries(value),
      Arr.map(([key, held]) => `${key}: ${literalOf(held)}`),
      Arr.join(", "),
    );
    return `(${entries})`;
  }
  return "none";
};

const named = (args: Readonly<Record<string, unknown>>): string =>
  pipe(
    Rec.toEntries(args),
    Arr.map(([key, value]) => `${ARGUMENT_NAMES[key] ?? key}: ${literalOf(value)}`),
    Arr.join(", "),
  );

type Annotated = Extract<Figure, { readonly _tag: "annotated" }>;

const pictureOf = (picture: Annotated["picture"]): string => {
  if ("image" in picture) {
    return `image(${quoted(picture.image)}, width: ${String(picture.width)}pt)`;
  }
  const { kind, width, height } = picture;
  const size = `width: ${String(width)}pt, height: ${String(height)}pt, radius: 28pt`;
  return `rect(${size}, fill: kinds.${kind}.fill, stroke: 2pt + kinds.${kind}.stroke)`;
};

const chart = (call: string): string =>
  pipe(
    ['#import "/.tako/tako.typ": figure', '#import "/.tako/charts.typ": *', "#show: figure", call],
    Arr.join("\n"),
  );

const drawing = (call: string): string =>
  pipe(['#import "/.tako/tako.typ": *', "#show: figure", call], Arr.join("\n"));

export const toTypst = (figure: Figure): string =>
  Match.value(figure).pipe(
    Match.tag("annotated", ({ picture, notes }) =>
      drawing(`#annotated(picture: ${pictureOf(picture)}, notes: ${literalOf(notes)})`),
    ),
    Match.tag("funnel", ({ stages, kind }) => {
      const pairs = pipe(
        stages,
        Arr.map(({ label, value }) => [label, value]),
      );
      return chart(`#funnel(${named({ stages: pairs, ...(kind && { kind }) })})`);
    }),
    Match.tag("trend", "stacked", "sankey", ({ _tag: name, ...args }) =>
      chart(`#${name}(${named(args)})`),
    ),
    Match.orElse(({ _tag: name, ...args }) => drawing(`#${name}(${named(args)})`)),
  );
