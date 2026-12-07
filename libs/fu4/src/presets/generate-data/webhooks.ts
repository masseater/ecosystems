import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";
import type { HttpClient } from "effect/http";
import { toString as textOf } from "mdast-util-to-string";

import type { GenerateDataError } from "./errors.ts";
import { renderDocs } from "./liquid.ts";
import { bodyRows, parseHtml, parseMarkdown, sections, tablesOf } from "./markdown.ts";
import type { Section } from "./markdown.ts";
import { EVENTS } from "./sources.ts";

/**
 * Heading of the docs section that comes before the event sections on the events page.
 * @hime5 fu4.generate-data.webhooks.introduction-heading
 */
const INTRODUCTION = "About events that trigger workflows";

/**
 * Heading level at which each workflow trigger event is documented.
 * @hime5 fu4.generate-data.webhooks.event-depth
 */
const EVENT_DEPTH = 2;

/**
 * Cell text the docs use for an event whose activity types are user-defined.
 * @hime5 fu4.generate-data.webhooks.custom-cell
 */
const CUSTOM = "Custom";

/**
 * Cell text the docs use for an event that has no activity types.
 * @hime5 fu4.generate-data.webhooks.not-applicable-cell
 */
const NOT_APPLICABLE = "Not applicable";

/**
 * Position of the activity types column in an event's table.
 * @hime5 fu4.generate-data.webhooks.activity-column
 */
const ACTIVITY_COLUMN = 1;

/**
 * Number of sections at the start of the events page that describe triggers in general rather than
 * one event.
 * @hime5 fu4.generate-data.webhooks.introduction-sections
 */
const INTRODUCTION_SECTIONS = 1;

/** Activity types a trigger event accepts under types, or custom when any name is allowed. */
export type ActivityTypes = readonly string[] | "custom";

/** Reads the activity types cell of an event table into the list of names it allows. */
const activityTypes = (cell: string): ActivityTypes => {
  if (cell === CUSTOM) {
    return "custom";
  }
  if (cell === NOT_APPLICABLE) {
    return [];
  }
  const text = textOf(parseHtml(cell));
  return pipe(Str.split(text, "- "), Arr.map(Str.trim), Arr.filter(Str.isNonEmpty));
};

/** Reads an event's name and activity types from its docs section, when the section has a table. */
const eventOf = (section: Section): Option.Option<readonly [string, ActivityTypes]> =>
  pipe(
    Arr.head(tablesOf(section)),
    Option.flatMap((table) => Arr.head(bodyRows(table))),
    Option.flatMap((row) => Arr.get(row.children, ACTIVITY_COLUMN)),
    Option.map((cell) => [section.title, activityTypes(Str.trim(textOf(cell)))] as const),
  );

/**
 * Generates the trigger events and their activity types from the GitHub docs page on workflow
 * events.
 * @internal
 * @hime5 fu4.generate-data.webhooks.webhooks
 */
export const webhooks: Effect.Effect<
  Record<string, ActivityTypes>,
  GenerateDataError,
  HttpClient.HttpClient
> = Effect.map(renderDocs(EVENTS), (source) =>
  pipe(
    sections(parseMarkdown(source)),
    Arr.filter((section) => section.depth === EVENT_DEPTH),
    Arr.dropWhile((section) => section.title !== INTRODUCTION),
    Arr.drop(INTRODUCTION_SECTIONS),
    Arr.map(eventOf),
    Arr.getSomes,
    Rec.fromEntries,
  ),
);
