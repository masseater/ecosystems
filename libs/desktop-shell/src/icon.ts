import { Array as Arr, Match, Predicate, Record as Rec, pipe } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";
import type { IconNode } from "lucide";

/** @hime5 desktop-shell.icon.svg-attributes */
const SVG_ATTRIBUTES = {
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  "stroke-width": "2",
  "stroke-linecap": "round",
  "stroke-linejoin": "round",
  "aria-hidden": "true",
} as const;

const attributesOf = (
  attrs: Readonly<Record<string, string | number | undefined>>,
): Readonly<Record<string, string>> =>
  pipe(attrs, Rec.filter(Predicate.isNotUndefined), Rec.map(String));

/** @internal */
export const Icon = <Msg>(html: Html.H<Msg>, node: IconNode): View.Content<Msg> =>
  html.svg
    .class("dsh-icon")
    .attrs(SVG_ATTRIBUTES)
    .children(
      pipe(
        node,
        Arr.map(([tag, attrs]) =>
          Match.value(tag).pipe(
            Match.when("circle", () => html.circle.attrs(attributesOf(attrs))),
            Match.when("line", () => html.line.attrs(attributesOf(attrs))),
            Match.when("rect", () => html.rect.attrs(attributesOf(attrs))),
            Match.orElse(() => html.path.attrs(attributesOf(attrs))),
          ),
        ),
      ),
    );
