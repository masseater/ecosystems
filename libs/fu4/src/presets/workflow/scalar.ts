import { Option, Predicate, pipe } from "effect";

import type { YamlNode } from "#/config/index.ts";
import { optional } from "#/presets/record/index.ts";
import { atoi, goFloat, parseGoFloat, quote } from "#/presets/text/index.ts";
import type { Bool, Float, Int } from "#/presets/workflow/types.ts";
import { textOf } from "#/presets/yaml/index.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { isExpressionAssigned } from "./expression-text.ts";
import type { Sink } from "./sink.ts";

/**
 * Placeholder numeric value for an integer or float given by an expression, and the bound
 * timeout-minutes must exceed.
 * @hime5 fu4.scalar.zero
 */
const ZERO = 0;

/**
 * YAML tags accepted where a float is expected, since integers and expression strings also qualify.
 * @hime5 fu4.scalar.float-tags
 */
const FLOAT_TAGS = new Set(["!!float", "!!int", "!!str"]);

/** Describes a YAML node by kind and tag for errors about an unexpected value. */
const nodeShape = (node: YamlNode): string => `${node.kind} node with ${quote(node.tag)} tag`;

/** Blank text at a node's position, standing in for a string that failed to parse. */
const emptyText = (node: YamlNode): Text => ({
  value: "",
  quoted: false,
  line: node.line,
  column: node.column,
});

/**
 * Verifies that a node is a scalar and, unless allowed, not empty, reporting the problem otherwise.
 */
export const checkString =
  (sink: Sink) =>
  (node: YamlNode, allowEmpty: boolean): boolean => {
    if (node.kind !== "scalar") {
      sink.error(node, `expected scalar node for string value but found ${nodeShape(node)}`);
      return false;
    }
    if (!allowEmpty && node.value === "") {
      sink.error(node, "string should not be empty");
      return false;
    }
    return true;
  };

/** Reads a scalar node as positioned text, yielding blank text after reporting a malformed one. */
export const parseString =
  (sink: Sink) =>
  (node: YamlNode, allowEmpty: boolean): Text => {
    if (!checkString(sink)(node, allowEmpty)) {
      return emptyText(node);
    }
    return textOf(node);
  };

/**
 * Reads a string node that must be exactly one expression placeholder, reporting what literal was
 * expected otherwise.
 */
export const parseExpression =
  (sink: Sink) =>
  (node: YamlNode, expecting: string): Option.Option<Text> => {
    if (!isExpressionAssigned(node.value)) {
      sink.error(
        node,
        `expecting a single \${{...}} expression or ${expecting}, but found plain text node`,
      );
      return Option.none();
    }
    return Option.some(textOf(node));
  };

/**
 * Reads a string node as an expression only when its whole value is one placeholder, without
 * reporting anything.
 */
export const mayParseExpression = (node: YamlNode): Option.Option<Text> =>
  pipe(
    Option.liftPredicate(
      node,
      (value) => value.tag === "!!str" && isExpressionAssigned(value.value),
    ),
    Option.map(textOf),
  );

/** Reads a boolean literal or an expression string standing for one. */
export const parseBool =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<Bool> => {
    if (node.kind !== "scalar" || (node.tag !== "!!bool" && node.tag !== "!!str")) {
      sink.error(node, `expected bool value but found ${nodeShape(node)}`);
      return Option.none();
    }
    const at = { line: node.line, column: node.column };
    if (node.tag === "!!str") {
      const expression = parseExpression(sink)(node, 'boolean literal "true" or "false"');
      return Option.some({ ...at, value: false, ...optional("expression")(expression) });
    }
    return Option.some({ ...at, value: node.value === "true" });
  };

/** Wraps a parsed expression as a numeric value whose number is unknown until the workflow runs. */
const fromExpression = (expression: Option.Option<Text>): Option.Option<Int> =>
  pipe(
    expression,
    Option.map((text): Int => ({ value: ZERO, expression: text })),
  );

/**
 * Converts an integer literal with Go's Atoi rules, reporting text it cannot read in actionlint's
 * wording.
 */
const integerLiteral =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<Int> => {
    const parsed = atoi(node.value);
    if (typeof parsed === "string") {
      const shown = quote(node.value);
      sink.error(
        node,
        `invalid integer value: ${shown}: strconv.Atoi: parsing ${shown}: ${parsed}`,
      );
      return Option.none();
    }
    return Option.some({ value: parsed });
  };

/** Reads an integer literal or an expression string standing for one. */
export const parseInteger =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<Int> => {
    if (node.kind !== "scalar" || (node.tag !== "!!int" && node.tag !== "!!str")) {
      sink.error(node, `expected scalar node for integer value but found ${nodeShape(node)}`);
      return Option.none();
    }
    if (node.tag === "!!str") {
      return fromExpression(parseExpression(sink)(node, "integer literal"));
    }
    return integerLiteral(sink)(node);
  };

/** Reads a float literal with Go's float syntax or an expression string standing for one. */
export const parseNumber =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<Float> => {
    if (node.kind !== "scalar" || !FLOAT_TAGS.has(node.tag)) {
      sink.error(node, `expected scalar node for float value but found ${nodeShape(node)}`);
      return Option.none();
    }
    if (node.tag === "!!str") {
      return fromExpression(parseExpression(sink)(node, "float number literal"));
    }
    const parsed = pipe(
      parseGoFloat(node.value),
      Option.filter((value) => !Number.isNaN(value)),
    );
    if (Option.isNone(parsed)) {
      const shown = quote(node.value);
      sink.error(
        node,
        `invalid float value: ${shown}: strconv.ParseFloat: parsing ${shown}: invalid syntax`,
      );
    }
    return pipe(
      parsed,
      Option.map((value): Float => ({ value })),
    );
  };

/** Reads timeout-minutes and reports a literal that is not greater than zero. */
export const parseTimeoutMinutes =
  (sink: Sink) =>
  (node: YamlNode): Option.Option<Float> => {
    const parsed = parseNumber(sink)(node);
    if (
      Option.isSome(parsed) &&
      Predicate.isUndefined(parsed.value.expression) &&
      parsed.value.value <= ZERO
    ) {
      sink.error(
        node,
        `value at "timeout-minutes" must be greater than zero: ${goFloat(parsed.value.value)}`,
      );
    }
    return parsed;
  };
