import { sortedRecord } from "@r_masseater/lint-host/collections";
import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Position, YamlNode } from "#/config/index.ts";
import { quote } from "#/presets/text/index.ts";
import { describePosition, pairsOf } from "#/presets/yaml/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { parseString } from "./scalar.ts";
import type { Sink } from "./sink.ts";

/**
 * One key and value of a YAML mapping, with the id used to detect duplicates, lowercased for
 * case-insensitive sections.
 */
export interface Entry {
  readonly id: string;
  readonly key: Text;
  readonly value: YamlNode;
}

/**
 * What a mapping is checked against: where it sits for messages, and whether it may be empty or
 * ignores key case.
 */
export interface MappingInput {
  readonly place: string;
  readonly node: YamlNode;
  readonly allowEmpty: boolean;
  readonly caseSensitive: boolean;
}

/**
 * YAML merge key, which GitHub Actions rejects and the parser reports.
 * @hime5 fu4.mapping.merge-key
 */
const MERGE_KEY = "<<";

/**
 * Entry count of a mapping with no keys, which a non-emptyable section reports.
 * @hime5 fu4.mapping.empty
 */
const EMPTY = 0;

/** Error text asking to remove a section that has no entries. */
const emptyMessage = (place: string): string =>
  `${place} should not be empty. please remove this section if it's unnecessary`;

/** Suffix added to a duplicate key error when keys of the section ignore case. */
const caseNote = (caseSensitive: boolean): string => {
  if (caseSensitive) {
    return "";
  }
  return ". note that this key is case insensitive";
};

/** Error text for a key defined twice in a mapping, pointing at its first definition. */
const duplicateMessage = (input: MappingInput, key: Text, previous: Position): string => {
  const note = caseNote(input.caseSensitive);
  return `key ${quote(key.value)} is duplicated in ${input.place}. previously defined at ${describePosition(previous)}${note}`;
};

/** Identity used to detect duplicate keys, lowercased when the mapping ignores case. */
const idOf = (input: MappingInput, key: Text): string => {
  if (input.caseSensitive) {
    return key.value;
  }
  return Str.toLowerCase(key.value);
};

/**
 * Running state while folding mapping pairs: positions of keys seen so far and the entries kept.
 */
interface Collected {
  readonly seen: Readonly<Record<string, Position>>;
  readonly entries: readonly Entry[];
}

/**
 * Adds one mapping pair to the collected entries, reporting merge keys and duplicates instead of
 * keeping them.
 */
const collectPair =
  (sink: Sink, input: MappingInput) =>
  (collected: Collected, pair: { readonly key: YamlNode; readonly value: YamlNode }): Collected => {
    const key = parseString(sink)(pair.key, false);
    const id = idOf(input, key);
    if (key.value === MERGE_KEY) {
      sink.error(key, `GitHub Actions does not support YAML merge key "${MERGE_KEY}"`);
      return collected;
    }
    return Option.match(Rec.get(collected.seen, id), {
      onSome: (previous) => {
        sink.error(key, duplicateMessage(input, key, previous));
        return collected;
      },
      onNone: () => ({
        seen: { ...collected.seen, [id]: key },
        entries: [...collected.entries, { id, key, value: pair.value }],
      }),
    });
  };

/**
 * Reports a node that is null or not a mapping where one is expected, telling the caller to stop.
 */
const nonMapping = (sink: Sink, input: MappingInput): boolean => {
  const { node, place } = input;
  if (node.kind === "scalar" && node.tag === "!!null") {
    if (!input.allowEmpty) {
      sink.error(node, emptyMessage(place));
    }
    return true;
  }
  if (node.kind !== "mapping") {
    sink.error(node, `${place} is ${node.kind} node but mapping node is expected`);
    return true;
  }
  return false;
};

/**
 * Reads a YAML mapping into ordered entries, reporting merge keys, duplicates and unwanted
 * emptiness.
 */
export const parseMapping =
  (sink: Sink) =>
  (input: MappingInput): readonly Entry[] => {
    if (nonMapping(sink, input)) {
      return [];
    }
    const { entries } = Arr.reduce(
      pairsOf(input.node),
      { seen: {}, entries: [] } satisfies Collected,
      collectPair(sink, input),
    );
    if (!input.allowEmpty && entries.length === EMPTY) {
      sink.error(input.node, emptyMessage(input.place));
    }
    return entries;
  };

/** Builds a reader for a named workflow section with fixed emptiness and case rules. */
const sectionWith =
  (flags: Pick<MappingInput, "allowEmpty" | "caseSensitive">) =>
  (sink: Sink) =>
  (section: string, node: YamlNode): readonly Entry[] =>
    parseMapping(sink)({ ...flags, node, place: `${quote(section)} section` });

/** Reader for a named section whose keys are case sensitive and that must not be empty. */
export const section = sectionWith({ allowEmpty: false, caseSensitive: true });

/** Reader for a named section whose keys ignore case and that must not be empty. */
export const caselessSection = sectionWith({ allowEmpty: false, caseSensitive: false });

/** Reader for a named section whose keys are case sensitive and that may be empty. */
export const emptyableSection = sectionWith({ allowEmpty: true, caseSensitive: true });

/** Reader for a named section whose keys ignore case and that may be empty. */
export const emptyableCaselessSection = sectionWith({ allowEmpty: true, caseSensitive: false });

/** Reads the value of a mapping entry as a string. */
export const entryText =
  (sink: Sink) =>
  (allowEmpty: boolean) =>
  (entry: Entry): Text =>
    parseString(sink)(entry.value, allowEmpty);

/** Turns mapping entries into a record sorted by their ids, with each value parsed. */
export const entryRecord =
  <Value>(parse: (entry: Entry) => Value) =>
  (entries: readonly Entry[]): Readonly<Record<string, Value>> =>
    sortedRecord(
      pipe(
        entries,
        Arr.map((entry): readonly [string, Value] => [entry.id, parse(entry)]),
      ),
    );
