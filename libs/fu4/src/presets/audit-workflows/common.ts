import { Array as Arr, Option, Predicate, Result, String as Str, pipe } from "effect";

import type {
  DockerUses,
  EnvValue,
  If,
  LoE,
  Permissions,
  RepositoryUses,
  Uses,
} from "#/presets/audit-workflows/common-model.ts";

import {
  boolean,
  literal,
  map,
  number,
  optional,
  record,
  string,
  untagged,
  unit,
} from "./decode.ts";
import type { Decoder, Fields } from "./decode.ts";

/**
 * Opening delimiter of a GitHub Actions expression.
 * @hime5 fu4.common.open
 */
const OPEN = "${{";

/**
 * Closing delimiter of a GitHub Actions expression.
 * @hime5 fu4.common.close
 */
const CLOSE = "}}";

/**
 * Path components at which an action reference has a subpath after owner and repo.
 * @hime5 fu4.common.slug-parts
 */
const SLUG_PARTS = 3;

/**
 * Path components taken by the owner and repo of an action reference.
 * @hime5 fu4.common.owner-repo
 */
const OWNER_REPO = 2;

/**
 * Step past the at sign to the git ref of an action reference.
 * @hime5 fu4.common.next
 */
const NEXT = 1;

/**
 * Number an if condition treats as false, also used as the start offset of slices.
 * @hime5 fu4.common.falsy
 */
const FALSY = 0;

/**
 * Scheme prefix of a uses reference to a container image.
 * @hime5 fu4.common.docker
 */
const DOCKER = "docker://";

/** Decoder of a map from permission scope to read, write or none. */
const PERMISSION_LEVELS = record(literal(["read", "write", "none"]));

/** Tells whether a value is wholly wrapped in expression delimiters. */
export const isFenced = (raw: string): boolean =>
  Str.startsWith(OPEN)(raw) && Str.endsWith(CLOSE)(raw);

/** Decodes a value that is either an expression or a literal of the inner decoder. */
export const loe =
  <Value>(inner: Decoder<Value>): Decoder<LoE<Value>> =>
  (node) => {
    const expr = Result.flatMap(string(node), (raw) =>
      Result.liftPredicate(raw, isFenced, () => "not an expression"),
    );
    if (Result.isSuccess(expr)) {
      return Result.succeed({ type: "expr", raw: expr.success });
    }
    return Result.map(inner(node), (value) => ({ type: "literal", value }));
  };

/** Gives the items of a literal list, or none when the list is an expression. */
export const literalItems = <Item>(items: LoE<readonly Item[]>): readonly Item[] => {
  if (items.type === "literal") {
    return items.value;
  }
  return [];
};

/** Decodes an environment variable value that may be empty, a string, a number or a boolean. */
export const envValue: Decoder<EnvValue> = untagged<EnvValue>(
  map(unit)(() => ({ type: "string", value: "" })),
  map(string)((value) => ({ type: "string", value })),
  map(number)((value) => ({ type: "number", value })),
  map(boolean)((value) => ({ type: "boolean", value })),
);

/** Decodes an env block into variables and their values. */
export const env: Decoder<ReadonlyMap<string, EnvValue>> = record(envValue);

/** Renders an environment variable value as text. */
export const displayEnv = (value: EnvValue): string => String(value.value);

/** Decodes an if key as a boolean, a number judged by truthiness, or an expression. */
export const ifCondition: Decoder<If> = untagged<If>(
  map(boolean)((value) => ({ type: "bool", value })),
  map(number)((value) => ({ type: "bool", value: value !== FALSY && !Number.isNaN(value) })),
  map(string)((raw) => ({ type: "expr", raw })),
);

/** Decodes a permissions key as read-all or write-all, or as explicit levels per scope. */
export const permissions: Decoder<Permissions> = untagged<Permissions>(
  map(literal(["read-all", "write-all"]))((base) => ({ type: "base", base })),
  map(PERMISSION_LEVELS)((each) => ({
    type: "explicit",
    permissions: each,
  })),
);

/**
 * Permissions a workflow or job gets when it sets none.
 * @hime5 fu4.common.default-permissions
 */
export const DEFAULT_PERMISSIONS: Permissions = { type: "base", base: "default" };

/** Tells whether the first image path component names a registry host rather than a namespace. */
const isRegistry = (registry: string): boolean =>
  registry === "localhost" || Str.includes(".")(registry) || Str.includes(":")(registry);

/** Cuts text around a separator found at an index. */
const splitAt =
  (text: string, separator: string) =>
  (index: number): readonly [string, string] => [
    Str.slice(FALSY, index)(text),
    Str.slice(index + separator.length)(text),
  ];

/** Cuts text at the first occurrence of a separator, if present. */
export const splitOnce = (
  text: string,
  separator: string,
): Option.Option<readonly [string, string]> =>
  pipe(text, Str.indexOf(separator), Option.map(splitAt(text, separator)));

/** Splits a container image into its name and its tag or digest. */
const imageParts = (image: string): Pick<DockerUses, "image" | "tag" | "hash"> => {
  const pinned = splitOnce(image, "@");
  if (Option.isSome(pinned)) {
    const [name, hash] = pinned.value;
    return { image: name, tag: Option.none(), hash: Option.some(hash) };
  }
  return Option.match(splitOnce(image, ":"), {
    onNone: () => ({ image, tag: Option.none(), hash: Option.none() }),
    onSome: ([name, tag]) => ({
      image: name,
      tag: Option.liftPredicate(tag, Str.isNonEmpty),
      hash: Option.none(),
    }),
  });
};

/** Parses a container image reference into registry, image, tag and digest. */
export const parseDocker = (raw: string): DockerUses => {
  const trimmed = Str.trim(raw);
  const registry = pipe(
    splitOnce(trimmed, "/"),
    Option.filter(([head]) => isRegistry(head)),
  );
  const image = Option.match(registry, { onNone: () => trimmed, onSome: ([, rest]) => rest });
  return {
    type: "docker",
    raw,
    registry: pipe(
      registry,
      Option.map(([head]) => head),
    ),
    ...imageParts(image),
  };
};

/** Gives the path inside the repository of an action reference, if any. */
const subpathOf = (components: readonly string[]): Option.Option<string> =>
  pipe(
    Option.liftPredicate(components, (each) => each.length >= SLUG_PARTS),
    Option.map((each) => pipe(Arr.drop(each, OWNER_REPO), Arr.join("/"))),
  );

/**
 * Builds a repository action reference from its path and git ref, failing when owner or repo is
 * missing.
 */
const repositoryOf =
  (raw: string, uses: string) =>
  ([path, gitRef]: readonly [string, string]): Result.Result<RepositoryUses, string> => {
    const components = Str.split("/")(path);
    const [owner, repo] = components;
    if (!Predicate.isString(owner) || !Predicate.isString(repo)) {
      return Result.fail(`malformed \`uses\` ref: owner/repo slug is too short: ${uses}`);
    }
    const subpath = subpathOf(components);
    return Result.succeed({
      type: "repository",
      raw,
      owner,
      repo,
      slug: Option.match(subpath, { onNone: () => path, onSome: () => `${owner}/${repo}` }),
      subpath,
      gitRef,
    });
  };

/** Parses an owner/repo action reference with an optional subpath and a required git ref. */
export const parseRepository = (raw: string): Result.Result<RepositoryUses, string> => {
  const uses = Str.trim(raw);
  return pipe(
    uses,
    Str.lastIndexOf("@"),
    Option.map((at) => [Str.slice(FALSY, at)(uses), Str.slice(at + NEXT)(uses)] as const),
    Result.fromOption(() => `malformed \`uses\` ref: missing \`@<ref>\` in ${uses}`),
    Result.flatMap(repositoryOf(raw, uses)),
  );
};

/** Parses a uses value as a local path, a container image or a repository action. */
export const parseUses = (raw: string): Result.Result<Uses, string> => {
  const uses = Str.trim(raw);
  if (Str.startsWith("./")(uses) || Str.startsWith("$/")(uses)) {
    return Result.succeed({ type: "local", raw: uses });
  }
  if (Str.startsWith(DOCKER)(uses)) {
    return Result.succeed(parseDocker(Str.slice(DOCKER.length)(uses)));
  }
  return parseRepository(uses);
};

/** Decodes the uses key of a step. */
export const stepUses: Decoder<Uses> = (node) => Result.flatMap(string(node), parseUses);

/**
 * Decodes the uses key of a job calling a reusable workflow, rejecting images and local references
 * with a ref.
 */
export const reusableUses: Decoder<Uses> = (node) =>
  Result.flatMap(stepUses(node), (uses) => {
    if (uses.type === "docker") {
      return Result.fail("docker action invalid in reusable workflow `uses`");
    }
    if (uses.type === "local" && Str.includes("@")(uses.raw)) {
      return Result.fail("local reusable workflow reference can't specify `@<ref>`");
    }
    return Result.succeed(uses);
  });

/** Decodes a value given as either a boolean or text, keeping it as text. */
export const boolOrString: Decoder<string> = untagged<string>(map(boolean)(String), string);

/** Identifier, condition and display name shared by every kind of step. */
export interface StepHead {
  readonly id: Option.Option<string>;
  readonly if: Option.Option<If>;
  readonly name: Option.Option<string>;
}

/** Decodes the identifier, condition and display name of a step. */
export const stepHead = (fields: Fields): Result.Result<StepHead, string> =>
  Result.gen(function* decode() {
    const id = yield* optional("id")(string)(fields);
    const condition = yield* optional("if")(ifCondition)(fields);
    const name = yield* optional("name")(string)(fields);
    return { id, if: condition, name };
  });
