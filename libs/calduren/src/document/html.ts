import { Array as Arr, Option, Predicate, Record as Rec, String as Str, pipe } from "effect";

/** @hime5 calduren.document.html.html */
export interface Html {
  readonly html: string;
}

/** @hime5 calduren.document.html.child */
export type Child = Html | string | number | readonly Child[];
/** @hime5 calduren.document.html.attr-value */
export type AttrValue = string | number | boolean;
/** @hime5 calduren.document.html.attrs */
export type Attrs = Readonly<Record<string, AttrValue>>;

/** @hime5 calduren.document.html.void */
const VOID: ReadonlySet<string> = new Set(["br", "hr", "img", "meta", "link", "input"]);

export const escape = (text: string): string =>
  pipe(
    text,
    Str.replaceAll("&", "&amp;"),
    Str.replaceAll("<", "&lt;"),
    Str.replaceAll(">", "&gt;"),
    Str.replaceAll('"', "&quot;"),
  );

export const raw = (html: string): Html => ({ html });

/** @hime5 calduren.document.html.empty */
export const EMPTY = raw("");

const isChildren = (child: Child): child is readonly Child[] => Arr.isArray(child);

export const renderChild = (child: Child): string => {
  if (Predicate.isString(child)) {
    return escape(child);
  }
  if (Predicate.isNumber(child)) {
    return escape(String(child));
  }
  if (isChildren(child)) {
    return pipe(
      child,
      Arr.map((item) => renderChild(item)),
      Arr.join(""),
    );
  }
  return child.html;
};

export const optional = (name: string, value: Option.Option<AttrValue>): Attrs =>
  Option.match(value, { onNone: () => ({}), onSome: (found) => ({ [name]: found }) });

const attribute = ([name, value]: readonly [string, AttrValue]): string => {
  if (value === true) {
    return ` ${name}`;
  }
  return ` ${name}="${escape(String(value))}"`;
};

export const el = (tag: string, attrs: Attrs, ...children: readonly Child[]): Html => {
  const written = pipe(
    Rec.toEntries(attrs),
    Arr.filter(([, value]) => value !== false),
    Arr.map(attribute),
    Arr.join(""),
  );
  if (VOID.has(tag)) {
    return raw(`<${tag}${written}>`);
  }
  return raw(`<${tag}${written}>${renderChild(children)}</${tag}>`);
};
