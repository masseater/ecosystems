import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { YamlKind, YamlNode } from "#/config/index.ts";
import { YAML_KIND } from "#/config/index.ts";
import { codePoints } from "#/presets/text/index.ts";

import { isNull, isQuoted, valueAt } from "./node.ts";

/** @hime5 fu4.yaml-decoder.sink */
export type Sink = (message: string) => void;

/** @hime5 fu4.yaml-decoder.shown-characters */
const SHOWN = 10;

/** @hime5 fu4.yaml-decoder.yaml11-true-words */
const TRUE = new Set(["y", "Y", "yes", "Yes", "YES", "on", "On", "ON"]);

/** @hime5 fu4.yaml-decoder.yaml11-false-words */
const FALSE = new Set(["n", "N", "no", "No", "NO", "off", "Off", "OFF"]);

/** @hime5 fu4.yaml-decoder.tagged-true-spellings */
const TRUE_TAGGED = new Set(["true", "True", "TRUE"]);

/** @hime5 fu4.yaml-decoder.kind-tags */
const TAGS: Readonly<Record<YamlKind, string>> = {
  mapping: "!!map",
  sequence: "!!seq",
  scalar: "",
  alias: "",
};

const tagOf = (node: YamlNode): string => {
  if (node.kind === YAML_KIND.mapping || node.kind === YAML_KIND.sequence) {
    return TAGS[node.kind];
  }
  return node.tag;
};

const shown = (node: YamlNode): string => {
  if (node.kind !== YAML_KIND.scalar) {
    return tagOf(node);
  }
  const chars = codePoints(node.value);
  const head = Arr.join(Arr.take(chars, SHOWN), "");
  if (chars.length > SHOWN) {
    return `${node.tag} \`${head} ...\``;
  }
  return `${node.tag} \`${head}\``;
};

const reporter =
  (describe: (node: YamlNode, detail: string) => string) =>
  (sink: Sink) =>
  (node: YamlNode, detail: string): void => {
    sink(`line ${String(node.line)}: ${describe(node, detail)}`);
  };

export const custom = reporter((_node, message) => message);

export const typeError = reporter(
  (node, target) => `cannot unmarshal ${shown(node)} into ${target}`,
);

export const decodeString =
  (sink: Sink) =>
  (node: YamlNode): string => {
    if (node.kind !== YAML_KIND.scalar) {
      typeError(sink)(node, "string");
      return "";
    }
    if (isNull(node)) {
      return "";
    }
    return node.value;
  };

export const decodeOptionalString =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<string> =>
    pipe(
      Option.liftPredicate(node, (found) => !isNull(found)),
      Option.map(decodeString(sink)),
    );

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

export const decodeBoolean =
  (sink: Sink) =>
  (node: YamlNode): boolean => {
    const found = pipe(
      Option.liftPredicate(node, (each) => each.kind === YAML_KIND.scalar),
      Option.flatMap(scalarBoolean),
    );
    if (Option.isNone(found)) {
      typeError(sink)(node, "bool");
      return false;
    }
    return found.value;
  };

export const flagAt =
  (sink: Sink) =>
  (key: string) =>
  (node: YamlNode): boolean =>
    Option.match(valueAt(key)(node), {
      onNone: () => false,
      onSome: decodeBoolean(sink),
    });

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

export const isMappingOrError =
  (sink: Sink) =>
  (node: YamlNode, where: string): boolean => {
    if (node.kind === YAML_KIND.mapping) {
      return true;
    }
    custom(sink)(
      node,
      `yaml: ${where} must be mapping node but ${node.kind} node was found at line:${String(node.line)}, col:${String(node.column)}`,
    );
    return false;
  };

export const lowerKey = (node: YamlNode): string => Str.toLowerCase(node.value);
