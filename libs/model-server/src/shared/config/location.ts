import { cacheRootEffect } from "@r_masseater/masseater-utils/plugin-kit";
import type { CacheRootError } from "@r_masseater/masseater-utils/plugin-kit";
import { Config, Effect, Option, Path, pipe } from "effect";

const PROTOCOL_VERSION = 1;
const NAME = "model-server";
const FALLBACK_TEMPORARY = "/tmp";
const FALLBACK_USER = "user";

export interface Location {
  readonly socket: string;
  readonly cache: string;
}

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
