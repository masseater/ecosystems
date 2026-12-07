import {
  Array as Arr,
  Function as Fn,
  Option,
  Order,
  pipe,
  Record as Rec,
  String as Str,
} from "effect";

import type { Skill } from "./skill.ts";

/** One npm package shown on the site, with its package metadata and the agent skills it ships. */
export interface Book {
  readonly name: string;
  readonly version: string;
  readonly description: string;
  readonly repository: Option.Option<string>;
  readonly directory: Option.Option<string>;
  readonly homepage: Option.Option<string>;
  readonly skills: readonly Skill[];
}

/** Skills of one skill type, listed together under one heading. */
export interface Group {
  readonly type: string;
  readonly skills: readonly Skill[];
}

/**
 * Every kind of page a book has: its overview, a skill, a skill's raw Markdown source, or a
 * reference file of a skill.
 */
export type Page =
  | { readonly kind: "overview" }
  | { readonly kind: "skill"; readonly name: string }
  | { readonly kind: "source"; readonly name: string }
  | { readonly kind: "reference"; readonly name: string; readonly file: string };

/** Lookup of a book's skills keyed by skill name. */
type Skills = Readonly<Record<string, Skill>>;

/**
 * Order in which skill types are listed, from lifecycle skills to security skills; unknown types
 * follow.
 * @hime5 intent-book.book.type-order
 */
const TYPE_ORDER: readonly string[] = [
  "lifecycle",
  "core",
  "sub-skill",
  "framework",
  "composition",
  "security",
];

/**
 * Type heading for skills whose frontmatter declares no type.
 * @hime5 intent-book.book.untyped-skill-type
 */
const OTHER = "other";

/**
 * Matches the extension removed from a reference file to form its route.
 * @hime5 intent-book.book.markdown-suffix
 */
const MARKDOWN_SUFFIX = /\.md$/u;

/**
 * Separates the package part from the skill name in a requires entry.
 * @hime5 intent-book.book.require-separator
 */
const REQUIRE_SEPARATOR = "#";

/**
 * Depth of a skill that requires no other skill of the book.
 * @hime5 intent-book.book.no-depth
 */
const NO_DEPTH = 0;

/**
 * Depth a skill gains over each skill it requires.
 * @hime5 intent-book.book.one-level
 */
const ONE_LEVEL = 1;

/**
 * Argument count at which the route builder is called data first rather than curried.
 * @hime5 intent-book.book.data-first-arity
 */
const DATA_FIRST_ARITY = 2;

/** Takes the skill name out of a requires entry, dropping any package prefix. */
export const requiredName = (requirement: string): string =>
  pipe(
    requirement,
    Str.split(REQUIRE_SEPARATOR),
    Arr.last,
    Option.getOrElse(Fn.constant(requirement)),
  );

/** Position of a skill type in the listing order, with unknown types placed last. */
const typeIndex = (type: string): number =>
  pipe(
    TYPE_ORDER,
    Arr.findFirstIndex((known) => known === type),
    Option.getOrElse(Fn.constant(TYPE_ORDER.length)),
  );

/** Sorts skill types by their listing position, then alphabetically. */
const byType: Order.Order<string> = Order.combine(
  Order.mapInput(Order.Number, typeIndex),
  Order.String,
);

/** Finds the skills of the book a skill requires, skipping those already visited to stop cycles. */
const requiredSkills =
  (byName: Skills, seen: readonly string[]) =>
  (skill: Skill): readonly Skill[] =>
    pipe(
      skill.requires,
      Arr.flatMap((requirement) => Option.toArray(Rec.get(byName, requiredName(requirement)))),
      Arr.filter((required) => !Arr.contains(seen, required.name)),
    );

/**
 * Length of the longest chain of required skills below a skill, so prerequisites are listed first.
 */
const depth =
  (byName: Skills, seen: readonly string[]) =>
  (skill: Skill): number =>
    pipe(
      skill,
      requiredSkills(byName, seen),
      Arr.map((required) => depth(byName, Arr.append(seen, skill.name))(required) + ONE_LEVEL),
      Arr.prepend(NO_DEPTH),
      Arr.max(Order.Number),
    );

/**
 * Sorts the skills of a group so that prerequisites come before the skills that require them, then
 * by name.
 */
const orderedByDepth = (skills: readonly Skill[]): readonly Skill[] => {
  const byName = Rec.fromIterableBy(skills, (skill) => skill.name);
  const compareDepth = Order.mapInput(Order.Number, depth(byName, []));
  const compareName = Order.mapInput(Order.String, (skill: Skill) => skill.name);
  return Arr.sort(skills, Order.combine(compareDepth, compareName));
};

/** Skill type a skill is grouped under, falling back to the untyped heading. */
export const typeOf = (skill: Skill): string => Option.getOrElse(skill.type, Fn.constant(OTHER));

/** Arranges a book's skills into type headings in listing order, each with prerequisites first. */
export const groupSkills = (skills: readonly Skill[]): readonly Group[] => {
  const grouped = Arr.groupBy(skills, typeOf);
  return pipe(
    Rec.toEntries(grouped),
    Arr.map(([type, members]) => ({ type, skills: orderedByDepth(members) })),
    Arr.sortBy(Order.mapInput(byType, (group: Group) => group.type)),
  );
};

/** Reading order of all skills across groups, used for previous and next links. */
export const orderedSkills = (groups: readonly Group[]): readonly Skill[] =>
  pipe(
    groups,
    Arr.flatMap((group) => group.skills),
  );

/** Names of the skills a skill requires. */
const requiredNames = (skill: Skill): readonly string[] =>
  pipe(skill.requires, Arr.map(requiredName));

/** Skills that require nothing but that others require, which readers should start with. */
export const entrySkills = (skills: readonly Skill[]): readonly Skill[] => {
  const required = pipe(skills, Arr.flatMap(requiredNames));
  return pipe(
    skills,
    Arr.filter(
      (skill) => Arr.isReadonlyArrayEmpty(skill.requires) && Arr.contains(required, skill.name),
    ),
  );
};

/** Path of a page inside its book's directory. */
const pageRoute = (page: Page): string => {
  switch (page.kind) {
    case "overview": {
      return "";
    }
    case "skill": {
      return `${page.name}/`;
    }
    case "source": {
      return `${page.name}.md`;
    }
    case "reference": {
      return `${page.name}/${Str.replace(MARKDOWN_SUFFIX, "")(page.file)}/`;
    }
    default: {
      return page satisfies never;
    }
  }
};

/** URL path of a page of a book, callable with the slug first or last. */
export const routeOf: {
  (page: Page): (slug: string) => string;
  (slug: string, page: Page): string;
} = Fn.dual(DATA_FIRST_ARITY, (slug: string, page: Page): string => `/${slug}/${pageRoute(page)}`);
