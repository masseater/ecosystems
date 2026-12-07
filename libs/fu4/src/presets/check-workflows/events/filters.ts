import { Array as Arr, Option, pipe } from "effect";

import type { Fail } from "#/presets/check-workflows/workflow-rule.ts";
import { quote } from "#/presets/text/index.ts";
import type { EventFilter } from "#/presets/workflow/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

/** A filter and its ignore counterpart for one event, with the events that accept them. */
export interface Exclusive {
  readonly filter: EventFilter | undefined;
  readonly ignore: EventFilter | undefined;
  readonly available: readonly string[];
}

/**
 * Count at which the message names one event rather than several.
 * @hime5 fu4.filters.single-count
 */
const SINGLE = 1;

/**
 * Singular or plural word for the events a filter is available for.
 * @hime5 fu4.filters.event-noun
 */
const NOUN: Readonly<Record<string, string>> = { true: "event", false: "events" };

/** Tells whether one position in the file comes before another. */
const isBefore = (left: Text, right: Text): boolean =>
  left.line < right.line || (left.line === right.line && left.column < right.column);

/** The position that comes later, where the conflict is reported. */
const laterOf = (left: Text, right: Text): Text => {
  if (isBefore(left, right)) {
    return right;
  }
  return left;
};

/** A filter only when it lists at least one pattern. */
const filled = (filter: EventFilter | undefined): Option.Option<EventFilter> =>
  Option.filter(Option.fromNullishOr(filter), (found) => Arr.isReadonlyArrayNonEmpty(found.values));

/** Reports a filter and its ignore form used together on one event, which GitHub rejects. */
const checkBoth = (fail: Fail, exclusive: Exclusive, hook: string): void => {
  const both = Option.all([filled(exclusive.filter), filled(exclusive.ignore)]);
  for (const [filter, ignore] of Option.toArray(both)) {
    fail(
      laterOf(filter.name, ignore.name),
      `both ${quote(filter.name.value)} and ${quote(ignore.name.value)} filters cannot be used for the same event ${quote(hook)}. note: use '!' to negate patterns`,
    );
  }
};

/**
 * Reports filters used on an event that does not support them, or used together with their ignore
 * form.
 */
export const checkExclusive =
  ({ fail, hook }: { readonly fail: Fail; readonly hook: string }) =>
  (exclusive: Exclusive): void => {
    if (Arr.contains(exclusive.available, hook)) {
      checkBoth(fail, exclusive, hook);
      return;
    }
    const noun = NOUN[String(exclusive.available.length <= SINGLE)];
    const used = pipe(
      [exclusive.filter, exclusive.ignore],
      Arr.flatMap((filter) => Option.toArray(filled(filter))),
    );
    for (const item of used) {
      fail(
        item.name,
        `${quote(item.name.value)} filter is not available for ${hook} event. it is only for ${Arr.join(exclusive.available, ", ")} ${noun}`,
      );
    }
  };
