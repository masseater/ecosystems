import type { Option } from "effect";

/** A workflow value written either literally or as a GitHub expression evaluated at run time. */
export type LoE<Value> =
  | { readonly type: "expr"; readonly raw: string }
  | { readonly type: "literal"; readonly value: Value };

/**
 * A scalar written as an environment variable or a with input, keeping whether YAML gave it as
 * text, a number or a boolean.
 */
export type EnvValue =
  | { readonly type: "string"; readonly value: string }
  | { readonly type: "number"; readonly value: number }
  | { readonly type: "boolean"; readonly value: boolean };

/** A step or job condition, either a fixed boolean or an expression. */
export type If =
  | { readonly type: "bool"; readonly value: boolean }
  | { readonly type: "expr"; readonly raw: string };

/** The blanket permission levels a workflow can grant its token at once. */
export type BasePermission = "default" | "read-all" | "write-all";

/** Access a token gets to one scope. */
export type Permission = Exclude<CacheMode, "write-only">;

/** Token permissions, given either as a blanket level or scope by scope. */
export type Permissions =
  | { readonly type: "base"; readonly base: BasePermission }
  | { readonly type: "explicit"; readonly permissions: ReadonlyMap<string, Permission> };

/**
 * Access levels a workflow can give, including write without read, shared by caches and token
 * scopes.
 * @hime5 fu4.common-model.cache-modes
 */
export const CACHE_MODES = ["read", "write", "write-only", "none"] as const;

/** One access level from the shared list. */
export type CacheMode = (typeof CACHE_MODES)[number];

/** An action taken from a GitHub repository at a ref, optionally from a subdirectory. */
export interface RepositoryUses {
  readonly type: "repository";
  readonly raw: string;
  readonly owner: string;
  readonly repo: string;
  readonly slug: string;
  readonly subpath: Option.Option<string>;
  readonly gitRef: string;
}

/** An action run from a container image, with optional registry, tag and digest. */
export interface DockerUses {
  readonly type: "docker";
  readonly raw: string;
  readonly registry: Option.Option<string>;
  readonly image: string;
  readonly tag: Option.Option<string>;
  readonly hash: Option.Option<string>;
}

/** An action read from a path in the same repository. */
export interface LocalUses {
  readonly type: "local";
  readonly raw: string;
}

/** Where a step's action comes from. */
export type Uses = RepositoryUses | DockerUses | LocalUses;
