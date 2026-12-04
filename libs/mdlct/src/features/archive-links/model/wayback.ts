import { Effect, Option, Schedule, Schema, pipe } from "effect";
import type { Cause } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";

import { snapshotUrlOf } from "./rewrite.ts";

const AVAILABILITY = "https://archive.org/wayback/available";
const SAVE = "https://web.archive.org/save/";
const POLL_INTERVAL = "15 seconds";
const POLLS = 12;
const POLL = Schedule.spaced(POLL_INTERVAL);

const Closest = Schema.Struct({ available: Schema.Boolean, timestamp: Schema.String });

const Snapshots = Schema.Struct({ closest: Schema.optionalKey(Closest) });

const Availability = Schema.Struct({ archived_snapshots: Snapshots });

/** @internal */
export const timestampIn = (body: unknown): Option.Option<string> =>
  pipe(
    Schema.decodeUnknownOption(Availability)(body),
    Option.flatMap((found) => Option.fromNullishOr(found.archived_snapshots.closest)),
    Option.filter((closest) => closest.available),
    Option.map((closest) => closest.timestamp),
  );

const lookup = (url: string): Effect.Effect<Option.Option<string>, never, HttpClient.HttpClient> =>
  HttpClient.get(AVAILABILITY, { urlParams: { url } }).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.map(timestampIn),
    Effect.orElseSucceed(() => Option.none<string>()),
  );

const archived = (
  url: string,
): Effect.Effect<string, Cause.NoSuchElementError, HttpClient.HttpClient> =>
  lookup(url).pipe(
    Effect.flatMap(Effect.fromOption),
    Effect.map((timestamp) => snapshotUrlOf(url, timestamp)),
  );

/** @internal */
export const snapshotOf = Effect.fn("snapshotOf")(function* snapshotOf(url: string) {
  const existing = yield* archived(url).pipe(Effect.option);
  if (Option.isSome(existing)) {
    return existing;
  }
  yield* HttpClient.get(`${SAVE}${url}`).pipe(Effect.ignore);
  return yield* archived(url).pipe(Effect.retry({ schedule: POLL, times: POLLS }), Effect.option);
});

/** @internal */
export const WaybackClient = FetchHttpClient.layer;
