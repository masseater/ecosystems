import { Boolean as Bool, Option, pipe } from "effect";
import type { Element } from "hast";
import { toHtml } from "hast-util-to-html";
import { h } from "hastscript";

/** Renders an element only when an optional value is present, giving nothing otherwise. */
export const optional =
  <Value>(build: (value: Value) => Element) =>
  (option: Option.Option<Value>): readonly Element[] =>
    pipe(option, Option.map(build), Option.toArray);

/** Renders elements only when a condition holds, giving nothing otherwise. */
export const when =
  (condition: boolean) =>
  (build: () => readonly Element[]): readonly Element[] =>
    Bool.match(condition, { onTrue: build, onFalse: () => [] });

/** Meta tag that declares the page as UTF-8 HTML. */
export const charset = (): Element =>
  h("meta", { httpEquiv: "content-type", content: "text/html; charset=utf-8" });

/** Serializes a head and body into a complete English HTML page with a doctype. */
export const htmlDocument = (input: {
  readonly head: readonly Element[];
  readonly body: readonly Element[];
}): string => {
  const page = h("html", { lang: "en" }, [h("head", [...input.head]), h("body", [...input.body])]);
  return toHtml({ type: "root", children: [{ type: "doctype" }, page] });
};
