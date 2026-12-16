import { Array as Arr, Option, Predicate, pipe } from "effect";

/** @hime5 quinvaro.html-tree.attribute */
export interface Attribute {
  readonly name: string;
  readonly value: string;
}

/** @hime5 quinvaro.html-tree.text-node */
export interface TextNode {
  readonly value: string;
}

/** @hime5 quinvaro.html-tree.parent-node */
export interface ParentNode {
  readonly childNodes: readonly object[];
}

/** @hime5 quinvaro.html-tree.element */
export interface Element extends ParentNode {
  readonly tagName: string;
  readonly attrs: readonly Attribute[];
}

const isText = (node: object): node is TextNode =>
  Predicate.hasProperty(node, "value") && Predicate.isString(node.value);

const isParent = (node: object): node is ParentNode =>
  Predicate.hasProperty(node, "childNodes") && Arr.isArray(node.childNodes);

export const isElement = <Node extends object>(node: Node): node is Node & Element =>
  isParent(node) && Predicate.hasProperty(node, "tagName") && Predicate.hasProperty(node, "attrs");

export const textOf = (node: ParentNode): string =>
  pipe(
    node.childNodes,
    Arr.map((child) => {
      if (isText(child)) {
        return child.value;
      }
      if (isParent(child)) {
        return textOf(child);
      }
      return "";
    }),
    Arr.join(""),
  );

export const attributeOf =
  (name: string) =>
  (element: Element): Option.Option<string> =>
    pipe(
      element.attrs,
      Arr.findFirst((attribute) => attribute.name === name),
      Option.map(({ value }) => value),
    );
