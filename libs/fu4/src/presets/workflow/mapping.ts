import { sortedRecord } from "@r_masseater/lint-host/collections";
import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { Position, YamlNode } from "#/config/index.ts";
import { YAML_KIND } from "#/config/index.ts";
import { quote } from "#/presets/text/index.ts";
import { describePosition, pairsOf } from "#/presets/yaml/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { parseString } from "./scalar.ts";
import type { Sink } from "./sink.ts";

/** @hime5 fu4.mapping.entry */
export interface Entry {
  readonly id: string;
  readonly key: Text;
  readonly value: YamlNode;
}

/** @hime5 fu4.mapping.mapping-input */
export interface MappingInput {
  readonly place: string;
  readonly node: YamlNode;
  readonly allowEmpty: boolean;
  readonly caseSensitive: boolean;
}

/** @hime5 fu4.mapping.merge-key */
const MERGE_KEY = "<<";

/** @hime5 fu4.mapping.empty */
const EMPTY = 0;

const emptyMessage = (place: string): string =>
  `${place} should not be empty. please remove this section if it's unnecessary`;

const caseNote = (caseSensitive: boolean): string => {
  if (caseSensitive) {
    return "";
  }
  return ". note that this key is case insensitive";
};

const duplicateMessage = (input: MappingInput, key: Text, previous: Position): string => {
  const note = caseNote(input.caseSensitive);
  return `key ${quote(key.value)} is duplicated in ${input.place}. previously defined at ${describePosition(previous)}${note}`;
};

const idOf = (input: MappingInput, key: Text): string => {
  if (input.caseSensitive) {
    return key.value;
  }
  return Str.toLowerCase(key.value);
};

/** @hime5 fu4.mapping.collected */
interface Collected {
  readonly seen: Readonly<Record<string, Position>>;
  readonly entries: readonly Entry[];
}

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

const nonMapping = (sink: Sink, input: MappingInput): boolean => {
  const { node, place } = input;
  if (node.kind === YAML_KIND.scalar && node.tag === "!!null") {
    if (!input.allowEmpty) {
      sink.error(node, emptyMessage(place));
    }
    return true;
  }
  if (node.kind !== YAML_KIND.mapping) {
    sink.error(node, `${place} is ${node.kind} node but mapping node is expected`);
    return true;
  }
  return false;
};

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

const sectionWith =
  (flags: Pick<MappingInput, "allowEmpty" | "caseSensitive">) =>
  (sink: Sink) =>
  (section: string, node: YamlNode): readonly Entry[] =>
    parseMapping(sink)({ ...flags, node, place: `${quote(section)} section` });

export const section = sectionWith({ allowEmpty: false, caseSensitive: true });

export const caselessSection = sectionWith({ allowEmpty: false, caseSensitive: false });

export const emptyableSection = sectionWith({ allowEmpty: true, caseSensitive: true });

export const emptyableCaselessSection = sectionWith({ allowEmpty: true, caseSensitive: false });

export const entryText =
  (sink: Sink) =>
  (allowEmpty: boolean) =>
  (entry: Entry): Text =>
    parseString(sink)(entry.value, allowEmpty);

export const entryRecord =
  <Value>(parse: (entry: Entry) => Value) =>
  (entries: readonly Entry[]): Readonly<Record<string, Value>> =>
    sortedRecord(
      pipe(
        entries,
        Arr.map((entry): readonly [string, Value] => [entry.id, parse(entry)]),
      ),
    );
