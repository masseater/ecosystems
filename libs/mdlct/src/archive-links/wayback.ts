import { Array as Arr, Effect, Option, Schedule, Schema, pipe } from "effect";
import type { Cause } from "effect";
import { FetchHttpClient, HttpClient, HttpClientResponse } from "effect/http";

import { snapshotUrlOf } from "./rewrite.ts";

/**
 * Wayback Machine endpoint that answers whether a URL already has an archived snapshot.
 * @hime5 mdlct.wayback.availability-endpoint
 */
const AVAILABILITY = "https://archive.org/wayback/available";

/**
 * Wayback Machine endpoint prefix that asks the archive to capture a URL now.
 * @hime5 mdlct.wayback.save-endpoint
 */
const SAVE = "https://web.archive.org/save/";

/**
 * Wait between checks for a snapshot that a save request has not produced yet.
 * @hime5 mdlct.wayback.poll-interval
 */
const POLL_INTERVAL = "15 seconds";

/**
 * How many times to check for a requested snapshot before giving up.
 * @hime5 mdlct.wayback.polls
 */
const POLLS = 12;

/**
 * Schedule of checks for a snapshot after a save request.
 * @hime5 mdlct.wayback.poll
 */
const POLL = Schedule.spaced(POLL_INTERVAL);

/**
 * Pattern of a snapshot URL path, capturing its fourteen-digit capture timestamp.
 * @hime5 mdlct.wayback.snapshot-path
 */
const SNAPSHOT_PATH = /\/web\/(?<timestamp>\d{14})\//u;

/** The nearest archived capture the availability API reports, and whether it can be viewed. */
const Closest = Schema.Struct({ available: Schema.Boolean, timestamp: Schema.String });

/** The archived captures part of an availability answer. */
const Snapshots = Schema.Struct({ closest: Schema.optionalKey(Closest) });

/** Shape of the availability API answer. */
const Availability = Schema.Struct({ archived_snapshots: Snapshots });

/**
 * Reads the capture timestamp of an available snapshot from an availability answer.
 * @internal
 */
export const timestampIn = (body: unknown): Option.Option<string> =>
  pipe(
    Schema.decodeUnknownOption(Availability)(body),
    Option.flatMap((found) => Option.fromNullishOr(found.archived_snapshots.closest)),
    Option.filter((closest) => closest.available),
    Option.map((closest) => closest.timestamp),
  );

/** Reads the capture timestamp from a snapshot URL. */
const timestampAt = (place: string): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(SNAPSHOT_PATH.exec(place)),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMapNullishOr((groups) => groups["timestamp"]),
  );

/**
 * Finds the capture timestamp among the places a save request redirected to or named.
 * @internal
 */
export const savedTimestamp = (places: readonly string[]): Option.Option<string> =>
  Arr.findFirst(places, timestampAt);

/** Logs that a save request answered without naming the snapshot it made. */
const unsaved = (
  url: string,
  response: HttpClientResponse.HttpClientResponse,
): Effect.Effect<void> =>
  Effect.logWarning(`${url}: save answered ${response.status} at ${response.url}`);

/**
 * Asks the archive to capture a URL and returns the new snapshot's timestamp when the answer names
 * it.
 */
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

/** Asks the archive for an existing snapshot of a URL, treating any failure as none. */
const lookup = (url: string): Effect.Effect<Option.Option<string>, never, HttpClient.HttpClient> =>
  HttpClient.get(AVAILABILITY, { urlParams: { url } }).pipe(
    Effect.flatMap(HttpClientResponse.filterStatusOk),
    Effect.flatMap((response) => response.json),
    Effect.map(timestampIn),
    Effect.orElseSucceed(() => Option.none<string>()),
  );

/** Snapshot URL of an existing capture, failing when the archive has none. */
const archived = (
  url: string,
): Effect.Effect<string, Cause.NoSuchElementError, HttpClient.HttpClient> =>
  lookup(url).pipe(
    Effect.flatMap(Effect.fromOption),
    Effect.map((timestamp) => snapshotUrlOf(url, timestamp)),
  );

/**
 * Finds or creates an archived copy of a URL, waiting for a fresh capture when needed.
 * @internal
 */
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

/**
 * HTTP client the archive requests are sent through.
 * @internal
 * @hime5 mdlct.wayback.client
 */
export const WaybackClient = FetchHttpClient.layer;
