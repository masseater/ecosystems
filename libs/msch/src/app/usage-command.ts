import {
  CALLS_METRIC,
  mergeTallies,
  talliesIn,
  usageMetricsOf,
} from "@r_masseater/masseater-utils/usage-meter/report";
import type { Tally } from "@r_masseater/masseater-utils/usage-meter/report";
import {
  Array as Arr,
  Clock,
  Config,
  Console,
  Effect,
  FileSystem,
  Option,
  Path,
  Redacted,
  pipe,
} from "effect";
import { Command, Flag } from "effect/cli";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";

import { USAGE_SPOOL } from "#/shared/config/index.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

import { ownRepository } from "./callers-command.ts";

/** @msch usage-metrics-path */
const METRICS_PATH = "/v1/metrics";

/** @msch usage-service-name */
const SERVICE_NAME = "msch";

/** @msch nanoseconds-per-millisecond */
const NANOS_PER_MILLI = 1_000_000n;

const spoolFiles = Effect.fn("spoolFiles")(function* spoolFiles(spool: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const names = yield* fs
    .readDirectory(spool)
    .pipe(Effect.orElseSucceed((): readonly string[] => []));
  return pipe(
    names,
    Arr.map((name) => path.join(spool, name)),
  );
});

const removed = (files: readonly string[]): Effect.Effect<void, never, FileSystem.FileSystem> =>
  FileSystem.FileSystem.pipe(
    Effect.flatMap((fs) =>
      Effect.forEach(files, (file) => fs.remove(file).pipe(Effect.ignore), {
        concurrency: "unbounded",
        discard: true,
      }),
    ),
  );

const posted = Effect.fn("posted")(function* posted(input: {
  readonly endpoint: string;
  readonly key: Redacted.Redacted;
  readonly body: unknown;
}) {
  const client = yield* HttpClient.HttpClient;
  const request = yield* HttpClientRequest.post(`${input.endpoint}${METRICS_PATH}`).pipe(
    HttpClientRequest.bearerToken(Redacted.value(input.key)),
    HttpClientRequest.bodyJson(input.body),
  );
  return yield* client.execute(request).pipe(Effect.flatMap(HttpClientResponse.filterStatusOk));
});

/** @internal */
export interface Target {
  readonly endpoint: string;
  readonly apiKeyEnv: string;
}

const spooledTallies = Effect.fn("spooledTallies")(function* spooledTallies(
  files: readonly string[],
) {
  const fs = yield* FileSystem.FileSystem;
  const texts = yield* Effect.forEach(
    files,
    (file) => fs.readFileString(file).pipe(Effect.orElseSucceed(() => "")),
    { concurrency: "unbounded" },
  );
  return mergeTallies(pipe(texts, Arr.flatMap(talliesIn)));
});

const bodyOf = Effect.fn("bodyOf")(function* bodyOf(tallies: readonly Tally[]) {
  const millis = yield* Clock.currentTimeMillis;
  const now = BigInt(millis) * NANOS_PER_MILLI;
  const name = yield* ownRepository().pipe(Effect.orElseSucceed(() => Option.none<string>()));
  return usageMetricsOf({
    resource: {
      "service.name": SERVICE_NAME,
      "vcs.repository.name": Option.getOrElse(name, () => ""),
    },
    startNanos: now,
    endNanos: now,
  })(tallies);
});

const sentOrKept = Effect.fn("sentOrKept")(function* sentOrKept(
  target: Target,
  files: readonly string[],
  tallies: readonly Tally[],
) {
  const key = yield* Config.option(Config.Redacted(target.apiKeyEnv)).pipe(
    Effect.orElseSucceed(() => Option.none<Redacted.Redacted>()),
  );
  if (Option.isNone(key)) {
    yield* Console.error(
      `msch usage: ${target.apiKeyEnv} is not set, so the ${CALLS_METRIC} counters of this run were dropped.`,
    );
    return yield* removed(files);
  }
  const body = yield* bodyOf(tallies);
  return yield* posted({ endpoint: target.endpoint, key: key.value, body }).pipe(
    Effect.matchEffect({
      onFailure: (error) =>
        Console.error(
          `msch usage: the counters stay in the spool for the next run: ${error.message}`,
        ),
      onSuccess: () => removed(files),
    }),
  );
});

/** @internal */
export const sendUsage = Effect.fn("sendUsage")(function* sendUsage(root: string, target: Target) {
  const path = yield* Path.Path;
  const files = yield* spoolFiles(path.join(root, USAGE_SPOOL));
  const tallies = yield* spooledTallies(files);
  if (Arr.isReadonlyArrayEmpty(tallies)) {
    return yield* removed(files);
  }
  return yield* sentOrKept(target, files, tallies);
});

const usage = Effect.fn("usage")(function* usage(target: Target) {
  const repository = yield* RepositoryFiles;
  return yield* sendUsage(repository.resolve("."), target);
});

/** @internal */
export const usageCommand = Command.make(
  "usage",
  {
    endpoint: Flag.String("endpoint").pipe(
      Flag.withDescription("Sends the counters to this OTLP/HTTP base URL"),
    ),
    apiKeyEnv: Flag.String("api-key-env").pipe(
      Flag.withDescription("Reads the bearer token from this environment variable"),
    ),
  },
  usage,
).pipe(
  Command.withDescription(
    "Sends the calls that metered libraries counted during the checks, then empties the spool",
  ),
);
