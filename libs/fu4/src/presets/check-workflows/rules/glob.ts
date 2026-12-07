import { Array as Arr, Option, pipe } from "effect";

import { NOOP, eachEvent, workflowRule } from "#/presets/check-workflows/workflow-rule.ts";
import type { Fail, Visitor } from "#/presets/check-workflows/workflow-rule.ts";
import { validatePath, validateRef } from "#/presets/glob/index.ts";
import type { InvalidGlob } from "#/presets/glob/index.ts";
import type { Event, EventFilter, WebhookEvent } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/**
 * Pointer to GitHub's filter pattern cheat sheet appended to every glob error.
 * @hime5 fu4.check-glob.note
 */
const NOTE =
  "note: filter pattern syntax is explained at https://docs.github.com/en/actions/using-workflows/workflow-syntax-for-github-actions#filter-pattern-cheat-sheet";

/**
 * Correction from a one-based error column to an offset within the text.
 * @hime5 fu4.check-glob.next
 */
const NEXT = 1;

/**
 * Error column meaning the glob error has no position inside the pattern, and the length of an
 * empty pattern.
 * @hime5 fu4.check-glob.none
 */
const NONE = 0;

/**
 * Offset from the start of a filter value to where its glob error is, counting an opening quote.
 */
const shiftOf = (text: Text, error: InvalidGlob): number => {
  const quote = Number(text.quoted);
  if (error.column === NONE) {
    return quote;
  }
  return quote + error.column - NEXT;
};

/** Reports each glob error of a filter value at its position in the workflow file. */
const reportErrors =
  (fail: Fail) =>
  (errors: readonly InvalidGlob[], text: Text): void => {
    for (const error of errors) {
      fail(
        { line: text.line, column: text.column + shiftOf(text, error) },
        `${error.message}. ${NOTE}`,
      );
    }
  };

/** Non-empty values of an optional event filter. */
const nonEmpty = (filter: EventFilter | undefined): readonly Text[] =>
  pipe(
    Option.fromNullishOr(filter),
    Option.match({ onNone: (): readonly Text[] => [], onSome: (found) => found.values }),
    Arr.filter((value) => value.value.length > NONE),
  );

/** Validates a branch or tag pattern, skipping an empty one. */
const checkRef =
  (fail: Fail) =>
  (text: Text): void => {
    if (text.value.length > NONE) {
      reportErrors(fail)(validateRef(text.value), text);
    }
  };

/** Validates the branch, tag and path filters of a webhook trigger. */
const checkWebhook =
  (fail: Fail) =>
  (event: WebhookEvent): void => {
    for (const filter of [event.branches, event.branchesIgnore, event.tags, event.tagsIgnore]) {
      for (const value of nonEmpty(filter)) {
        checkRef(fail)(value);
      }
    }
    for (const value of [...nonEmpty(event.paths), ...nonEmpty(event.pathsIgnore)]) {
      reportErrors(fail)(validatePath(value.value), value);
    }
  };

/**
 * Validates the patterns of image_version triggers and webhook filters, ignoring other triggers.
 */
const checkEvent =
  (fail: Fail) =>
  (event: Event): void => {
    if (event.type === "image_version") {
      for (const version of event.versions) {
        checkRef(fail)(version);
      }
      return;
    }
    if (event.type === "webhook") {
      checkWebhook(fail)(event);
    }
  };

/**
 * Actionlint check that reports invalid branch, tag and path filter patterns.
 * @hime5 fu4.check-glob.rule
 */
export const glob = workflowRule({
  description: "Reports invalid branch, tag and path filter patterns",
  docs: "https://github.com/rhysd/actionlint/blob/main/docs/checks.md#check-glob-pattern",
  visitor: (fail): Visitor => ({
    ...NOOP,
    workflowPre: eachEvent(checkEvent(fail)),
    jobPre: (job): void => {
      const version = pipe(
        Option.fromNullishOr(job.snapshot),
        Option.flatMap((snapshot) => Option.fromNullishOr(snapshot.version)),
      );
      for (const found of Option.toArray(version)) {
        checkRef(fail)(found);
      }
    },
  }),
});
