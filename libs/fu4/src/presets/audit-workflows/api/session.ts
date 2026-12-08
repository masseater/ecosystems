import { Array as Arr, Config, Deferred, Effect, Option, Redacted, pipe } from "effect";

import type { GitHubClient } from "#/presets/audit-workflows/github.ts";

import { startClient } from "./platform.ts";

/**
 * Character joining the root, host and token of a cache key, which none of them can contain.
 * @hime5 fu4.session.key-separator
 */
const SEPARATOR = "\u0000";

/**
 * GitHub token for online audits, read from ZIZMOR_GITHUB_TOKEN, GH_TOKEN or GITHUB_TOKEN in that
 * order.
 * @hime5 fu4.session.github-token
 */
const TOKEN = Config.Redacted("ZIZMOR_GITHUB_TOKEN").pipe(
  Config.orElse(() => Config.Redacted("GH_TOKEN")),
  Config.orElse(() => Config.Redacted("GITHUB_TOKEN")),
  Config.option,
);

/**
 * GitHub API clients already started, shared per root, host and token so concurrent audits reuse
 * one.
 * @hime5 fu4.session.clients
 */
const clients = new Map<string, Deferred.Deferred<GitHubClient>>();

/**
 * Starts a GitHub client and records it in the shared cache so later callers wait for the same one.
 */
const fresh = (key: string, start: Effect.Effect<GitHubClient>): Effect.Effect<GitHubClient> => {
  const deferred = Deferred.makeUnsafe<GitHubClient>();
  clients.set(key, deferred);
  return Effect.tap(start, (client) => Deferred.succeed(deferred, client));
};

/** Returns the cached GitHub client for a root, host and token, starting one on first use. */
const clientFor =
  (host: string, root: string) =>
  (token: Redacted.Redacted): Effect.Effect<GitHubClient> => {
    const key = pipe([root, host, Redacted.value(token)], Arr.join(SEPARATOR));
    return Option.match(Option.fromNullishOr(clients.get(key)), {
      onSome: Deferred.await,
      onNone: () => fresh(key, startClient({ host, root, token })),
    });
  };

/** Gives a GitHub client for online audits of a host, or nothing when no token is configured. */
export const githubFor =
  (host: string) =>
  (root: string): Effect.Effect<Option.Option<GitHubClient>> =>
    TOKEN.pipe(
      Effect.orElseSucceed(Option.none<Redacted.Redacted>),
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.succeedNone,
          onSome: (token) => token.pipe(clientFor(host, root), Effect.asSome),
        }),
      ),
    );
