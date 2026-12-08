import { Array as Arr, Result, String as Str, pipe, Option, identity } from "effect";

import type { YamlNode } from "#/config/index.ts";
import type { LoE } from "#/presets/audit-workflows/common-model.ts";
import type {
  Container,
  Matrix,
  MatrixRow,
  MatrixValue,
  NormalJobModel,
  Strategy,
} from "#/presets/audit-workflows/workflow-model.ts";
import { isNull } from "#/presets/yaml/index.ts";

import { env, loe, parseDocker } from "./common.ts";
import {
  boolean,
  defaulted,
  entriesOf,
  map,
  number,
  optional,
  record,
  required,
  sequence,
  string,
  struct,
  untagged,
} from "./decode.ts";
import type { Decoder } from "./decode.ts";
import { emptyEnv, noStrings } from "./workflow-shared.ts";

/** Writes a YAML float the way GitHub Actions prints it, with a trailing .0 for whole numbers. */
const floatText = (raw: string): string => {
  const value = Number(raw);
  if (Number.isInteger(value)) {
    return `${String(value)}.0`;
  }
  return String(value);
};

/**
 * How matrix scalars of each YAML core tag are rendered as text, matching how GitHub Actions
 * expands them.
 * @hime5 fu4.job-decode.text-by-tag
 */
const TEXT_BY_TAG: Readonly<Record<string, (raw: string) => string>> = {
  "!!int": (raw) => String(Number(raw)),
  "!!float": floatText,
  "!!bool": Str.toLowerCase,
};

/** Turns a YAML scalar into a matrix value, normalizing numbers and booleans by tag. */
const scalarText = (node: YamlNode): MatrixValue => {
  if (isNull(node)) {
    return { kind: "null" };
  }
  const format = Option.getOrElse(
    Option.fromNullishOr(TEXT_BY_TAG[node.tag]),
    () => identity<string>,
  );
  return { kind: "scalar", text: format(node.value) };
};

/** Converts any YAML node of a strategy matrix into a matrix value tree. */
export const matrixValue = (node: YamlNode): MatrixValue => {
  if (node.kind === "sequence") {
    return { kind: "array", items: pipe(node.children, Arr.map(matrixValue)) };
  }
  if (node.kind === "mapping") {
    return {
      kind: "object",
      entries: pipe(
        Result.getOrElse(entriesOf(node), () => []),
        Arr.map(([key, value]) => [key, matrixValue(value)] as const),
      ),
    };
  }
  return scalarText(node);
};

/** Decoder that accepts any node as a matrix value. */
const anyValue: Decoder<MatrixValue> = (node) => Result.succeed(matrixValue(node));

/** Decodes one include or exclude entry of a matrix as key and value pairs. */
const matrixRow: Decoder<MatrixRow> = (node) =>
  Result.map(entriesOf(node), (entries) =>
    pipe(
      entries,
      Arr.map(([key, value]) => [key, matrixValue(value)] as const),
    ),
  );

/**
 * Matrix keys that add or remove combinations rather than define a dimension.
 * @hime5 fu4.job-decode.reserved-matrix-keys
 */
const RESERVED = new Set(["include", "exclude"]);

/** Decoder of a dimension's values, a list or an expression. */
const dimensionValues = loe(sequence(anyValue));

/** Decodes one named dimension of a matrix with its values. */
const dimension = ([key, value]: readonly [string, YamlNode]): Result.Result<
  readonly [string, LoE<readonly MatrixValue[]>],
  string
> =>
  pipe(
    dimensionValues(value),
    Result.map((decoded) => [key, decoded] as const),
  );

/** Decodes every matrix key other than include and exclude as a dimension. */
const dimensions: Decoder<Matrix["dimensions"]> = (node) =>
  pipe(
    entriesOf(node),
    Result.flatMap((entries) =>
      pipe(
        entries,
        Arr.filter(([key]) => !RESERVED.has(key)),
        Arr.map(dimension),
        Result.all,
      ),
    ),
    Result.map((value) => ({ type: "literal", value }) as const),
  );

/** Decoder of include or exclude lists, given literally or as an expression. */
const matrixRows = loe(sequence(matrixRow));

/** Default for a missing include or exclude list: no combinations. */
const noRows = () => ({ type: "literal", value: [] }) as const;

/** Decodes a job's strategy matrix into its dimensions and include and exclude rows. */
const matrix: Decoder<Matrix> = struct((fields) =>
  Result.gen(function* decode() {
    const include = yield* defaulted("include")(matrixRows)(noRows)(fields);
    const exclude = yield* defaulted("exclude")(matrixRows)(noRows)(fields);
    const dims = yield* dimensions(fields.node);
    return { include, exclude, dimensions: dims };
  }),
);

/**
 * Smallest value max-parallel accepts, since it must be an unsigned integer.
 * @hime5 fu4.job-decode.unsigned-minimum
 */
const MINIMUM = 0;

/** Accepts only non-negative integers written as YAML ints, as GitHub Actions requires. */
const unsigned: Decoder<number> = (node) =>
  Result.flatMap(number(node), (value) =>
    Result.liftPredicate(
      value,
      (each) => node.tag === "!!int" && each >= MINIMUM,
      () => "expected u64",
    ),
  );

/** Decodes a job's strategy, validating fail-fast and max-parallel and keeping the matrix. */
export const strategy: Decoder<Strategy> = struct((fields) =>
  Result.gen(function* decode() {
    const each = yield* optional("matrix")(loe(matrix))(fields);
    yield* optional("fail-fast")(loe(boolean))(fields);
    yield* optional("max-parallel")(loe(unsigned))(fields);
    return { matrix: each };
  }),
);

/** Decodes a Docker image reference, literal or as an expression. */
const dockerImage = loe(map(string)((raw) => parseDocker(raw)));

/** Decodes the registry username and password of a job container. */
const credentials = struct((fields) =>
  Result.gen(function* decode() {
    const username = yield* optional("username")(string)(fields);
    const password = yield* optional("password")(string)(fields);
    return { username, password };
  }),
);

/** Decodes a job or service container, written as an image name or a full mapping. */
export const container: Decoder<Container> = untagged<Container>(
  map(dockerImage)((image): Container => ({ type: "name", image })),
  struct((fields) =>
    Result.gen(function* decode() {
      const image = yield* required("image")(dockerImage)(fields);
      const creds = yield* optional("credentials")(credentials)(fields);
      const containerEnv = yield* defaulted("env")(loe(env))(emptyEnv)(fields);
      yield* defaulted("volumes")(sequence(string))(noStrings)(fields);
      yield* optional("options")(string)(fields);
      return {
        type: "container",
        image,
        credentials: creds,
        env: containerEnv,
      };
    }),
  ),
);

/** Decodes the service containers a job starts, by name. */
export const services: Decoder<NormalJobModel["services"]> = loe((node) =>
  Result.map(record(container)(node), (each) => [...each.entries()]),
);
