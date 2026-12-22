import { Config, Effect, Option, Path, pipe } from "effect";

import type { CacheRootError } from "#/cache-root.ts";
import { cacheRootEffect } from "#/cache.ts";

/** @hime5 node-repo.model-server-location.protocol-version */
const PROTOCOL_VERSION = 1;

/** @hime5 node-repo.model-server-location.name */
const NAME = "model-server";

/** @hime5 node-repo.model-server-location.fallback-temporary */
const FALLBACK_TEMPORARY = "/tmp";

/** @hime5 node-repo.model-server-location.fallback-user */
const FALLBACK_USER = "user";

/** @hime5 node-repo.model-server-location.location */
export interface Location {
  readonly socket: string;
  readonly cache: string;
}

/** @hime5 node-repo.model-server-location.location-options */
export interface LocationOptions {
  readonly socket?: string;
  readonly cache?: string;
}

const variable = (name: string): Effect.Effect<Option.Option<string>> =>
  Config.option(Config.NonEmptyString(name)).pipe(Effect.orElseSucceed(Option.none));

const userId = (): string =>
  pipe(
    Option.fromNullishOr(globalThis.process.getuid),
    Option.map((read) => `${read.call(globalThis.process)}`),
    Option.getOrElse(() => FALLBACK_USER),
  );

const defaultSocket = Effect.fnUntraced(function* defaultSocket() {
  const path = yield* Path.Path;
  const temporary = yield* variable("TMPDIR");
  return path.join(
    Option.getOrElse(temporary, () => FALLBACK_TEMPORARY),
    `${NAME}-${userId()}`,
    `v${PROTOCOL_VERSION}.sock`,
  );
});

/** @internal */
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
