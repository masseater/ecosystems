import { localDirectory, once } from "@r_masseater/node-repo/local-state";
import { leaveRunning } from "@r_masseater/node-repo/process";
import { Duration, Effect, FileSystem, Option, Path, Predicate, Schedule } from "effect";
import type { Layer, PlatformError } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import type { Rpc, RpcClient, RpcClientError, RpcGroup } from "effect/rpc";

import { connectOnce } from "#/connect/index.ts";
import { ENDPOINT_FILE, urlIn } from "#/contract/index.ts";
import { serveIn, untilIdle, watchedProtocol } from "#/serve-rpcs/index.ts";

import { nameOf } from "./identity.ts";

/** @hime5 local-rpc-server.local-server.retry-interval */
const RETRY_INTERVAL = Duration.fromInputUnsafe("200 millis");

/** @hime5 local-rpc-server.local-server.tries-per-start */
const TRIES_PER_START = 10;

/** @hime5 local-rpc-server.local-server.longest-opening */
const LONGEST_OPENING = Duration.fromInputUnsafe("1 second");

/** @hime5 local-rpc-server.local-server.opening-share */
const OPENING_SHARE = 2;

/** @hime5 local-rpc-server.local-server.retries */
const RETRIES = {
  schedule: Schedule.spaced(RETRY_INTERVAL),
  times: TRIES_PER_START,
  until: (answer: Option.Option<unknown>): boolean => Option.isSome(answer),
};

type LocalServer<Rpcs extends Rpc.Any> = Readonly<{
  owner: string;
  rpcs: RpcGroup.RpcGroup<Rpcs>;
  main: URL;
  stopAfter: Duration.Input;
}>;

/** @hime5 local-rpc-server.local-server.ask-options */
type AskOptions = Readonly<{
  within: Duration.Input;
  whenStopped?: "skip" | "wait" | undefined;
}>;

type Client<Rpcs extends Rpc.Any> = RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>;

/** @hime5 local-rpc-server.local-server.files */
type Files = FileSystem.FileSystem | Path.Path;

type Use<Rpcs extends Rpc.Any, Value, Failure, Requirements> = (
  client: Client<Rpcs>,
) => Effect.Effect<Value, Failure, Requirements>;

type Unreachable<Failure> = Extract<Failure, RpcClientError.RpcClientError>;

type Asked<Value, Failure, Requirements> = Effect.Effect<
  Option.Option<Value>,
  Exclude<Failure, Unreachable<Failure>>,
  Requirements
>;

type Server<Rpcs extends Rpc.Any> = Readonly<{
  serve: <Failure, Requirements>(
    handlers: Layer.Layer<Rpc.ToHandler<Rpcs>, Failure, Requirements>,
  ) => Effect.Effect<
    void,
    Failure | PlatformError.PlatformError,
    Files | Requirements | Rpc.Middleware<Rpcs> | Rpc.ServicesServer<Rpcs>
  >;
  ask: <Value, Failure, Requirements>(
    question: Use<Rpcs, Value, Failure, Requirements>,
    options: AskOptions,
  ) => Asked<
    Value,
    Failure,
    ChildProcessSpawner.ChildProcessSpawner | Files | Requirements | Rpc.MiddlewareClient<Rpcs>
  >;
}>;

const isUnreachable = <Failure>(failure: Failure): failure is Unreachable<Failure> =>
  Predicate.isTagged(failure, "RpcClientError");

const addressIn = Effect.fn(function* addressIn(directory: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const text = yield* fs.readFileString(path.join(directory, ENDPOINT_FILE));
  return yield* urlIn(text);
});

const openingWithin = (within: Duration.Input): Duration.Duration =>
  Duration.fromInputUnsafe(within).pipe(
    Duration.divideUnsafe(OPENING_SHARE),
    Duration.min(LONGEST_OPENING),
  );

const askedIn = <Rpcs extends Rpc.Any, Value, Failure, Requirements>(
  directory: string,
  rpcs: RpcGroup.RpcGroup<Rpcs>,
  {
    question,
    within,
  }: Readonly<{
    question: Use<Rpcs, Value, Failure, Requirements>;
    within: Duration.Input;
  }>,
): Asked<Value, Failure, Files | Requirements | Rpc.MiddlewareClient<Rpcs>> =>
  addressIn(directory).pipe(
    Effect.asSome,
    Effect.catchTag("SchemaError", () => Effect.succeed(Option.none<string>())),
    Effect.catchReason("PlatformError", "NotFound", () => Effect.succeed(Option.none<string>())),
    Effect.orDie,
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (address) => {
          const reached = connectOnce(rpcs, address, openingWithin(within)).pipe(
            Effect.flatMap(question),
            Effect.asSome,
            Effect.catchIf(isUnreachable, () => Effect.succeedNone),
          );
          return Effect.scoped(reached);
        },
      }),
    ),
  );

/** @stability experimental */
export const localServer = <Rpcs extends Rpc.Any>({
  owner,
  rpcs,
  main,
  stopAfter,
}: LocalServer<Rpcs>): Server<Rpcs> => {
  const placed = nameOf(main, rpcs).pipe(Effect.map((name) => ({ owner, name })));
  const directory = placed.pipe(Effect.flatMap(localDirectory), Effect.orDie);
  const until: Parameters<typeof serveIn>[0]["until"] = (protocol) =>
    watchedProtocol(protocol).pipe(
      Effect.map((watched) => [watched.protocol, untilIdle(stopAfter)(watched)]),
    );
  return {
    serve: Effect.fn(function* serve(handlers) {
      const place = yield* placed;
      const served = yield* localDirectory(place);
      yield* once(place, serveIn({ directory: served, rpcs, handlers, until }));
    }),
    ask: Effect.fn(
      function* ask(question, { within, whenStopped = "skip" }) {
        const kept = yield* directory;
        const asked = askedIn(kept, rpcs, { question, within });
        const answer = yield* asked;
        if (Option.isSome(answer)) {
          return answer;
        }
        const askedAgain = asked.pipe(Effect.repeat(RETRIES));
        const start = leaveRunning(main).pipe(Effect.orDie);
        if (whenStopped === "skip") {
          return yield* start.pipe(Effect.as(answer));
        }
        return yield* start.pipe(
          Effect.andThen(askedAgain),
          Effect.repeat({ until: Option.isSome }),
        );
      },
      (asking, _question, { within }) =>
        asking.pipe(Effect.timeoutOption(within), Effect.map(Option.flatten)),
    ),
  };
};
