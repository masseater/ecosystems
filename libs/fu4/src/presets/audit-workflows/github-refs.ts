import { Array as Arr, Effect, Option, Order, String as Str, pipe } from "effect";

import type {
  GitHubClient,
  GitHubEffect,
  NamedRef,
  ResolvedRef,
} from "#/presets/audit-workflows/github.ts";

import { refSlug } from "./uses.ts";
import type { RepoRef } from "./uses.ts";

/**
 * Character that splits a tag name or an action subpath into segments.
 * @hime5 fu4.github-refs.separator
 */
const SEPARATOR = "/";

/** Takes the last segment of an action subpath. */
const leafOf = (subpath: string): string =>
  Option.getOrElse(Arr.last(Str.split(SEPARATOR)(subpath)), () => subpath);

/** Tells whether a tag name sits under a prefix followed by a slash. */
const underPrefix =
  (name: string) =>
  (prefix: string): boolean =>
    Str.startsWith(`${prefix}${SEPARATOR}`)(name);

/**
 * Tells whether a tag fits the action: a tag scoped to its subpath for a monorepo action, or an
 * unscoped tag otherwise.
 */
const preferred =
  (subpath: Option.Option<string>) =>
  (name: string): boolean =>
    Option.match(subpath, {
      onNone: () => !Str.includes(SEPARATOR)(name),
      onSome: (path) => pipe([path, leafOf(path)], Arr.some(underPrefix(name))),
    });

/** Orders tags so that fitting ones come last and, among equals, longer names come later. */
const rank = (subpath: Option.Option<string>): Order.Order<NamedRef> =>
  Order.combine(
    Order.mapInput(Order.Boolean, (tag: NamedRef) => preferred(subpath)(tag.name)),
    Order.mapInput(Order.Number, (tag: NamedRef) => tag.name.length),
  );

/** Picks the most fitting and most specific tag that points at a given commit. */
export const bestTag =
  (subpath: Option.Option<string>) =>
  (commit: string) =>
  (tags: readonly NamedRef[]): Option.Option<NamedRef> =>
    pipe(
      tags,
      Arr.filter((tag) => tag.commit === commit),
      (matching) => Arr.sort(matching, rank(subpath)),
      Arr.last,
    );

/** Reads the action subpath from a reference, which only uses references have. */
const subpathOf = (ref: RepoRef): Option.Option<string> => {
  if (ref.type === "uses") {
    return ref.uses.subpath;
  }
  return Option.none();
};

/**
 * Looks up the repository's tags and picks the best one for a pinned commit, so a comment can name
 * the version.
 */
export const longestTag =
  (client: GitHubClient) =>
  (ref: RepoRef) =>
  (commit: string): GitHubEffect<Option.Option<NamedRef>> =>
    Option.match(refSlug(ref), {
      onNone: () => Effect.succeedNone,
      onSome: (slug) =>
        Effect.map(client.refs(slug.full), ({ tags }) => bestTag(subpathOf(ref))(commit)(tags)),
    });

/** Resolves a branch or tag name in a repository to its commit, preferring branches. */
export const lookupRef =
  (client: GitHubClient) =>
  (slug: string) =>
  (name: string): GitHubEffect<Option.Option<ResolvedRef>> =>
    Effect.map(client.refs(slug), ({ branches, tags }) =>
      pipe(
        Arr.findFirst(branches, (branch) => branch.name === name),
        Option.map((branch): ResolvedRef => ({
          name: branch.name,
          commit: branch.commit,
          kind: "branch",
        })),
        Option.orElse(() =>
          pipe(
            Arr.findFirst(tags, (tag) => tag.name === name),
            Option.map((tag): ResolvedRef => ({ name: tag.name, commit: tag.commit, kind: "tag" })),
          ),
        ),
      ),
    );
