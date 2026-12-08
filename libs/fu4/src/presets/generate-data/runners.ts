import { Array as Arr, Effect, Option, Predicate, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";
import type { Element } from "hast";
import { selectAll } from "hast-util-select";
import type { ListItem, Root, RootContent } from "mdast";
import { toString as textOf } from "mdast-util-to-string";

import type { GenerateDataError } from "./errors.ts";
import { renderDocs } from "./liquid.ts";
import {
  bodyRows,
  htmlOf,
  inlineCodes,
  parseHtml,
  parseMarkdown,
  sectionTitled,
  sections,
  tablesOf,
  textOfHtml,
} from "./markdown.ts";
import type { Section } from "./markdown.ts";
import { LARGER_RUNNERS, SELF_HOSTED, STANDARD_RUNNERS } from "./sources.ts";

/**
 * Matches a larger runners docs heading and captures the operating system it covers.
 * @hime5 fu4.generate-data.runners.available-heading
 */
const AVAILABLE = /^Available (?<os>\S+) /u;

/**
 * Matches everything up to the last slash of a runner image link, leaving the image name.
 * @hime5 fu4.generate-data.runners.image-path
 */
const IMAGE_PATH = /^.*\//u;

/**
 * Heading of the self-hosted runner docs section that lists the default labels.
 * @hime5 fu4.generate-data.runners.default-labels-heading
 */
const DEFAULT_LABELS = "Using default labels to route jobs";

/**
 * Words that mark a default label list item as describing the operating system.
 * @hime5 fu4.generate-data.runners.operating-system
 */
const OPERATING_SYSTEM = "operating system";

/** A runs-on label of a GitHub-hosted runner with its operating system and runner image. */
export interface HostedLabel {
  readonly label: string;
  readonly os: string;
  readonly image: string;
}

/**
 * Labels every self-hosted runner gets by default, split into operating system labels and the rest.
 */
export interface SelfHostedLabels {
  readonly os: readonly string[];
  readonly other: readonly string[];
}

/** Generated runner labels: the GitHub-hosted ones and the defaults of self-hosted runners. */
export interface Runners {
  readonly hosted: readonly HostedLabel[];
  readonly selfHosted: SelfHostedLabels;
}

/** Gives the link target of an HTML anchor, or empty text when it has none. */
const hrefOf = (link: Element): string =>
  pipe(
    Option.liftPredicate(link.properties, Predicate.hasProperty("href")),
    Option.map((properties) => properties.href),
    Option.filter(Str.isString),
    Option.getOrElse(() => ""),
  );

/**
 * Reads the hosted labels in one row of the standard runners table, with the row's operating system
 * and the image each label links to.
 */
const standardRow = (row: Element): readonly HostedLabel[] => {
  const cells = selectAll("td", row);
  const os = pipe(
    Arr.head(cells),
    Option.map(textOfHtml),
    Option.getOrElse(() => ""),
  );
  return pipe(
    Arr.last(cells),
    Option.map((cell) => selectAll("code > a", cell)),
    Option.getOrElse(Arr.empty<Element>),
    Arr.map((link) => ({
      label: textOfHtml(link),
      os: Str.toLowerCase(os),
      image: Str.replace(IMAGE_PATH, "")(hrefOf(link)),
    })),
  );
};

/**
 * Collects the labels of the standard GitHub-hosted runners from the HTML table in their docs page.
 */
const standardRunners = (root: Root): readonly HostedLabel[] => {
  const html = parseHtml(pipe(root.children, Arr.map(htmlOf), Arr.join("")));
  return pipe(selectAll("tr", html), Arr.flatMap(standardRow));
};

/**
 * Reads the labels in one larger runners table cell, naming a synthetic image from the operating
 * system and position.
 */
const largerLabels =
  (os: string) =>
  (cell: RootContent, index: number): readonly HostedLabel[] =>
    pipe(
      parseHtml(htmlOf(cell)),
      (html) => selectAll("code", html),
      Arr.map((code) => ({
        label: textOfHtml(code),
        os: Str.toLowerCase(os),
        image: `${os}-larger-${String(index)}`,
      })),
    );

/** Collects the larger runner labels documented in a section about one operating system. */
const largerSection = (section: Section): readonly HostedLabel[] =>
  pipe(
    Option.fromNullishOr(AVAILABLE.exec(section.title)),
    Option.flatMap((match) => Option.fromNullishOr(match.groups)),
    Option.flatMap((groups) => Option.fromNullishOr(groups["os"])),
    Option.map((os) =>
      pipe(
        tablesOf(section),
        Arr.flatMap((table) =>
          pipe(
            bodyRows(table),
            Arr.map((row) => Arr.last(row.children)),
            Arr.getSomes,
            Arr.flatMap(largerLabels(os)),
          ),
        ),
      ),
    ),
    Option.getOrElse(Arr.empty<HostedLabel>),
  );

/** Tells whether a default label list item describes the operating system label. */
const isOperatingSystem = (item: ListItem): boolean => Str.includes(OPERATING_SYSTEM)(textOf(item));

/** Gives the inline code labels in list items, in lowercase. */
const codesOf = (items: readonly ListItem[]): readonly string[] =>
  pipe(items, Arr.flatMap(inlineCodes), Arr.map(Str.toLowerCase));

/** Reads the default labels of self-hosted runners from their docs page. */
const selfHostedRunners = (root: Root): SelfHostedLabels => {
  const items = pipe(
    sectionTitled(DEFAULT_LABELS)(root),
    Option.flatMap((section) => Arr.findFirst(section.nodes, (node) => node.type === "list")),
    Option.map((list) => list.children),
    Option.getOrElse(Arr.empty<ListItem>),
  );
  return {
    os: codesOf(pipe(items, Arr.filter(isOperatingSystem))),
    other: codesOf(
      pipe(
        items,
        Arr.filter((item) => !isOperatingSystem(item)),
      ),
    ),
  };
};

/**
 * Generates the runner labels from the GitHub docs pages on standard, larger and self-hosted
 * runners.
 * @internal
 * @hime5 fu4.generate-data.runners.runners
 */
export const runners: Effect.Effect<Runners, GenerateDataError, HttpClient.HttpClient> = Effect.gen(
  function* runners() {
    const [standard, larger, selfHosted] = yield* Effect.all(
      [renderDocs(STANDARD_RUNNERS), renderDocs(LARGER_RUNNERS), renderDocs(SELF_HOSTED)],
      { concurrency: "unbounded" },
    );
    const largerLabelsFound = pipe(sections(parseMarkdown(larger)), Arr.flatMap(largerSection));
    const hosted = Arr.dedupeWith(
      [...standardRunners(parseMarkdown(standard)), ...largerLabelsFound],
      (left, right) => left.label === right.label,
    );
    return { hosted, selfHosted: selfHostedRunners(parseMarkdown(selfHosted)) };
  },
);
