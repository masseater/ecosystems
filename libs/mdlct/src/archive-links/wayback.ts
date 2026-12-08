import { Array as Arr, Effect, Option, Schedule, Schema, pipe } from "effect";
import type { Cause } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";

import { snapshotUrlOf } from "./rewrite.ts";

/** @hime5 mdlct.wayback.availability-endpoint Wayback Machine endpoint that answers whether a URL already has an archived snapshot. */
const AVAILABILITY = "https://archive.org/wayback/available";

/** @hime5 mdlct.wayback.save-endpoint Wayback Machine endpoint prefix that asks the archive to capture a URL now. */
const SAVE = "https://web.archive.org/save/";

/** @hime5 mdlct.wayback.poll-interval Wait between checks for a snapshot that a save request has not produced yet. */
const POLL_INTERVAL = "15 seconds";

/** @hime5 mdlct.wayback.polls How many times to check for a requested snapshot before giving up. */
const POLLS = 12;

/** @hime5 mdlct.wayback.poll Schedule of checks for a snapshot after a save request. */
const POLL = Schedule.spaced(POLL_INTERVAL);

/** @hime5 mdlct.wayback.snapshot-path Pattern of a snapshot URL path, capturing its fourteen-digit capture timestamp. */
const SNAPSHOT_PATH = /\/web\/(?<timestamp>\d{14})\//u;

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

const timestampAt = (place: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(SNAPSHOT_PATH.exec(place)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMapNullishOr((groups) => groups["timestamp"]),
  );

/** @internal */
export const savedTimestamp = (places: readonly string[]): Option.Option<string> =>
  Arr.findFirst(places, timestampAt);

const unsaved = (
  url: string,
  response: HttpClientResponse.HttpClientResponse,
): Effect.Effect<void> =>
  Effect.logWarning(`${url}: save answered ${response.status} at ${response.url}`);

const save = (url: string): Effect.Effect<Option.Option<string>, never, HttpClient.HttpClient> =>
  HttpClient.get(`${SAVE}${url}`).pipe(
    Effect.map((response) => ({
      response,
      saved: savedTimestamp([
        response.url,
        ...Option.toArray(Option.fromNullishOr(response.headers["content-location"])),
      ]),
    })),
    Effect.tap(({ response, saved }) =>
      Effect.when(unsaved(url, response), Effect.succeed(Option.isNone(saved))),
    ),
    Effect.map(({ saved }) => saved),
    Effect.tapError(({ message }) => Effect.logWarning(`${url}: save failed: ${message}`)),
    Effect.orElseSucceed(() => Option.none<string>()),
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
  const saved = yield* save(url);
  if (Option.isSome(saved)) {
    return Option.some(snapshotUrlOf(url, saved.value));
  }
  return yield* archived(url).pipe(Effect.retry({ schedule: POLL, times: POLLS }), Effect.option);
});

/** @hime5 mdlct.wayback.client HTTP client the archive requests are sent through. @internal */
export const WaybackClient = FetchHttpClient.layer;
