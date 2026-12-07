import { Array as Arr, Predicate, String as Str, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import { quote, sortedQuotes } from "#/presets/text/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { parseString } from "./scalar.ts";
import type { Sink } from "./sink.ts";

/**
 * Child count of a section with no entries, which most sections report.
 * @hime5 fu4.sequence.empty
 */
const EMPTY = 0;

/**
 * Count of expected keys at which the message names the single key instead of listing them.
 * @hime5 fu4.sequence.one-expected
 */
const ONE = 1;

/**
 * A key found in a workflow section where it does not belong, with the keys that section accepts.
 */
export interface UnexpectedInput {
  readonly key: Text;
  readonly section: string;
  readonly expected: readonly string[];
}

/**
 * Phrases a section for messages, quoting a bare key name and keeping a longer description as
 * written.
 */
const sectionName = (section: string): string => {
  if (Str.includes(" ")(section)) {
    return section;
  }
  return `${quote(section)} section`;
};

/** Words the unexpected key report, naming the one expected key or listing the accepted ones. */
const unexpectedMessage = (input: UnexpectedInput): string => {
  const section = sectionName(input.section);
  const key = quote(input.key.value);
  const [first] = input.expected;
  if (input.expected.length === ONE && Predicate.isNotUndefined(first)) {
    return `expected ${quote(first)} key for ${section} but got ${key}`;
  }
  if (input.expected.length === EMPTY) {
    return `unexpected key ${key} for ${section}`;
  }
  return `unexpected key ${key} for ${section}. expected one of ${sortedQuotes(input.expected)}`;
};

/** Reports a key that a workflow section does not accept. */
export const unexpectedKey =
  (sink: Sink) =>
  (input: UnexpectedInput): void => {
    sink.error(input.key, unexpectedMessage(input));
  };

/** Reports a workflow section that must not be empty. */
export const reportEmpty =
  (sink: Sink) =>
  (section: string, node: YamlNode): void => {
    sink.error(node, `${quote(section)} section should not be empty`);
  };

/** Tells whether a section has entries, reporting it when it is empty. */
export const checkNotEmpty =
  (sink: Sink) =>
  (section: string, node: YamlNode): boolean => {
    if (node.children.length === EMPTY) {
      reportEmpty(sink)(section, node);
      return false;
    }
    return true;
  };

/** A workflow section expected to be a sequence, and whether it may be empty. */
export interface SequenceInput {
  readonly section: string;
  readonly node: YamlNode;
  readonly allowEmpty: boolean;
}

/** A section of strings, adding whether each string may be empty. */
export interface StringsInput extends SequenceInput {
  readonly allowElementEmpty: boolean;
}

/** Tells whether a section is a sequence with entries as required, reporting it otherwise. */
export const checkSequence =
  (sink: Sink) =>
  (input: SequenceInput): boolean => {
    const { node, section } = input;
    if (node.kind !== "sequence") {
      sink.error(
        node,
        `${quote(section)} section must be sequence node but got ${node.kind} node with ${quote(node.tag)} tag`,
      );
      return false;
    }
    return input.allowEmpty || checkNotEmpty(sink)(section, node);
  };

/**
 * Reads a section that must be a sequence of strings, reporting its errors and returning nothing on
 * a bad shape.
 */
export const parseStringSequence =
  (sink: Sink) =>
  (input: StringsInput): readonly Text[] => {
    if (!checkSequence(sink)(input)) {
      return [];
    }
    return pipe(
      input.node.children,
      Arr.map((child) => parseString(sink)(child, input.allowElementEmpty)),
    );
  };

/** Reads a section that may be one string or a sequence of strings, as in needs or runs-on. */
export const parseStringOrSequence =
  (sink: Sink) =>
  (input: StringsInput): readonly Text[] => {
    const { node } = input;
    if (node.kind !== "scalar") {
      return parseStringSequence(sink)(input);
    }
    if (input.allowEmpty && node.tag === "!!null") {
      return [];
    }
    return [parseString(sink)(node, input.allowElementEmpty)];
  };
