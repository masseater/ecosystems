import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { YamlKind, YamlNode } from "#/config/index.ts";
import { codePoints } from "#/presets/text/index.ts";

import { isNull, isQuoted, valueAt } from "./node.ts";

/**
 * Receives each decoding problem as a printed message, so decoders keep going and report every
 * error the way go-yaml does.
 */
export type Sink = (message: string) => void;

/**
 * How many characters of a scalar an unmarshal error quotes before cutting it off with an ellipsis.
 * @hime5 fu4.yaml-decoder.shown-characters
 */
const SHOWN = 10;

/**
 * Plain YAML 1.1 words that go-yaml reads as true for a boolean field, beyond the tagged true
 * spellings.
 * @hime5 fu4.yaml-decoder.yaml11-true-words
 */
const TRUE = new Set(["y", "Y", "yes", "Yes", "YES", "on", "On", "ON"]);

/**
 * Plain YAML 1.1 words that go-yaml reads as false for a boolean field.
 * @hime5 fu4.yaml-decoder.yaml11-false-words
 */
const FALSE = new Set(["n", "N", "no", "No", "NO", "off", "Off", "OFF"]);

/**
 * Spellings of a scalar already resolved as a bool tag that mean true.
 * @hime5 fu4.yaml-decoder.tagged-true-spellings
 */
const TRUE_TAGGED = new Set(["true", "True", "TRUE"]);

/**
 * Tag printed for each node kind in an unmarshal error, since collections carry no tag of their own
 * on the node.
 * @hime5 fu4.yaml-decoder.kind-tags
 */
const TAGS: Readonly<Record<YamlKind, string>> = {
  mapping: "!!map",
  sequence: "!!seq",
  scalar: "",
  alias: "",
};

/** Gives the YAML tag of a node, using the collection tag for mappings and sequences. */
const tagOf = (node: YamlNode): string => {
  if (node.kind === "mapping" || node.kind === "sequence") {
    return TAGS[node.kind];
  }
  return node.tag;
};

/** Renders a node for an error message: its tag, plus a shortened quote of the text for scalars. */
const shown = (node: YamlNode): string => {
  if (node.kind !== "scalar") {
    return tagOf(node);
  }
  const chars = codePoints(node.value);
  const head = Arr.join(Arr.take(chars, SHOWN), "");
  if (chars.length > SHOWN) {
    return `${node.tag} \`${head} ...\``;
  }
  return `${node.tag} \`${head}\``;
};

/** Builds a reporter that prefixes a message with the node's line and sends it to a sink. */
const reporter =
  (describe: (node: YamlNode, detail: string) => string) =>
  (sink: Sink) =>
  (node: YamlNode, detail: string): void => {
    sink(`line ${String(node.line)}: ${describe(node, detail)}`);
  };

/** Reports a free-form message at a node's line. */
export const custom = reporter((_node, message) => message);

/**
 * Reports that a node cannot be read into the wanted Go type, worded like a go-yaml unmarshal
 * error.
 */
export const typeError = reporter(
  (node, target) => `cannot unmarshal ${shown(node)} into ${target}`,
);

/** Reads a scalar as text, treating null as empty and reporting any collection found instead. */
export const decodeString =
  (sink: Sink) =>
  (node: YamlNode): string => {
    if (node.kind !== "scalar") {
      typeError(sink)(node, "string");
      return "";
    }
    if (isNull(node)) {
      return "";
    }
    return node.value;
  };

/** Reads text that may be left null, giving nothing when it is. */
export const decodeOptionalString =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<string> =>
    pipe(
      Option.liftPredicate(node, (found) => !isNull(found)),
      Option.map(decodeString(sink)),
    );

/**
 * Interprets a scalar as true or false by go-yaml's rules, or gives nothing when the text is not a
 * boolean.
 */
const scalarBoolean = (node: YamlNode): Option.Option<boolean> => {
  if (isNull(node)) {
    return Option.some(false);
  }
  if (node.tag === "!!bool") {
    return Option.some(TRUE_TAGGED.has(node.value));
  }
  if (isQuoted(node)) {
    return Option.none();
  }
  if (TRUE.has(node.value)) {
    return Option.some(true);
  }
  return Option.liftPredicate(false, () => FALSE.has(node.value));
};

/**
 * Reads a boolean field, reporting a type error and falling back to false when the node is not one.
 */
export const decodeBoolean =
  (sink: Sink) =>
  (node: YamlNode): boolean => {
    const found = pipe(
      Option.liftPredicate(node, (each) => each.kind === "scalar"),
      Option.flatMap(scalarBoolean),
    );
    if (Option.isNone(found)) {
      typeError(sink)(node, "bool");
      return false;
    }
    return found.value;
  };

/** Reads an optional boolean under a key of a mapping, false when the key is missing. */
export const flagAt =
  (sink: Sink) =>
  (key: string) =>
  (node: YamlNode): boolean =>
    Option.match(valueAt(key)(node), {
      onNone: () => false,
      onSome: decodeBoolean(sink),
    });

/**
 * Tells whether a field holds a value of the expected kind, reporting a type error when it holds
 * another kind.
 */
export const isPresent =
  (sink: Sink) =>
  (node: YamlNode, kind: YamlKind, target: string): boolean => {
    if (isNull(node)) {
      return false;
    }
    if (node.kind !== kind) {
      typeError(sink)(node, target);
      return false;
    }
    return true;
  };

/** Checks that a section is a mapping, reporting where it is not in go-yaml's wording. */
export const isMappingOrError =
  (sink: Sink) =>
  (node: YamlNode, where: string): boolean => {
    if (node.kind === "mapping") {
      return true;
    }
    custom(sink)(
      node,
      `yaml: ${where} must be mapping node but ${node.kind} node was found at line:${String(node.line)}, col:${String(node.column)}`,
    );
    return false;
  };

/** Gives a key's text in lower case, for matching keys without regard to case. */
export const lowerKey = (node: YamlNode): string => Str.toLowerCase(node.value);
