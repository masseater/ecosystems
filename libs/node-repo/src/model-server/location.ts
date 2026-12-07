import { Config, Effect, Option, Path, pipe } from "effect";

import { cacheRootEffect } from "#/cache.ts";
import type { CacheRootError } from "#/cache.ts";

/**
 * Version of the RPC protocol, put in the socket name so clients and servers of different versions
 * never meet.
 * @hime5 node-repo.model-server-location.protocol-version
 */
const PROTOCOL_VERSION = 1;

/**
 * Name of the model server used for its socket and cache directories.
 * @hime5 node-repo.model-server-location.name
 */
const NAME = "model-server";

/**
 * Temporary directory used for the socket when TMPDIR is not set.
 * @hime5 node-repo.model-server-location.fallback-temporary
 */
const FALLBACK_TEMPORARY = "/tmp";

/**
 * User part of the socket directory on platforms without user ids.
 * @hime5 node-repo.model-server-location.fallback-user
 */
const FALLBACK_USER = "user";

/** Where a model server listens and keeps its downloaded models. */
export interface Location {
  readonly socket: string;
  readonly cache: string;
}

/** Socket path and cache directory given by the caller in place of the defaults. */
export interface LocationOptions {
  readonly socket?: string;
  readonly cache?: string;
}

/** Reads a non-empty environment variable, if set. */
const variable = (name: string): Effect.Effect<Option.Option<string>> =>
  Config.option(Config.NonEmptyString(name)).pipe(Effect.orElseSucceed(Option.none));

/** Current user's id, so each user gets a model server of their own. */
const userId = (): string =>
  pipe(
    Option.fromNullishOr(globalThis.process.getuid),
    Option.map((read) => `${read.call(globalThis.process)}`),
    Option.getOrElse(() => FALLBACK_USER),
  );

/** Socket path under the temporary directory, per user and protocol version. */
const defaultSocket = Effect.fnUntraced(function* defaultSocket() {
  const path = yield* Path.Path;
  const temporary = yield* variable("TMPDIR");
  return path.join(
    Option.getOrElse(temporary, () => FALLBACK_TEMPORARY),
    `${NAME}-${userId()}`,
    `v${PROTOCOL_VERSION}.sock`,
  );
});

/**
 * Settles the socket and cache of the model server from the options, falling back to the defaults.
 * @internal
 */
export const resolveLocation = Effect.fnUntraced(function* resolveLocation(
  options: LocationOptions,
): Effect.fn.Return<Location, CacheRootError, Path.Path> {
  const socket = yield* Option.match(Option.fromNullishOr(options.socket), {
    onNone: defaultSocket,
    onSome: Effect.succeed,
  });
  const cache = yield* Option.match(Option.fromNullishOr(options.cache), {
    onNone: () => cacheRootEffect([NAME]),
    onSome: Effect.succeed,
  });
  return { socket, cache };
});
