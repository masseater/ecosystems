import { localDirectory, once } from "@r_masseater/node-repo/local-state";
import { leaveRunning } from "@r_masseater/node-repo/process";
import {
  Duration,
  Effect,
  FileSystem,
  Option,
  Path,
  Predicate,
  Schedule,
  String as Str,
} from "effect";
import type { Layer } from "effect";
import type { ChildProcessSpawner } from "effect/process";
import type { Rpc, RpcClient, RpcClientError, RpcGroup } from "effect/rpc";

import { connectOnce } from "#/connect/index.ts";
import { ENDPOINT_FILE, urlIn } from "#/contract/index.ts";
import { serveIn, untilIdle, watchedProtocol } from "#/serve-rpcs/index.ts";

/** @hime5 morvexa.local-server.retry-interval */
const RETRY_INTERVAL = Duration.fromInputUnsafe("200 millis");

/** @hime5 morvexa.local-server.name-length */
const NAME_LENGTH = 200;

type LocalServer<Rpcs extends Rpc.Any> = Readonly<{
  owner: string;
  rpcs: RpcGroup.RpcGroup<Rpcs>;
  main: URL;
  stopAfter: Duration.Input;
}>;

/** @hime5 morvexa.local-server.ask-options */
type AskOptions = Readonly<{
  within: Duration.Input;
  whenStopped?: "skip" | "wait" | undefined;
}>;

type Client<Rpcs extends Rpc.Any> = RpcClient.RpcClient<Rpcs, RpcClientError.RpcClientError>;

/** @hime5 morvexa.local-server.files */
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
    Failure,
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

const askedIn = <Rpcs extends Rpc.Any, Value, Failure, Requirements>(
  directory: string,
  rpcs: RpcGroup.RpcGroup<Rpcs>,
  question: Use<Rpcs, Value, Failure, Requirements>,
): Asked<Value, Failure, Files | Requirements | Rpc.MiddlewareClient<Rpcs>> =>
  addressIn(directory).pipe(
    Effect.option,
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (address) => {
          const reached = connectOnce(rpcs, address).pipe(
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
  const place = { owner, name: Str.takeRight(NAME_LENGTH)(main.pathname) };
  const directory = localDirectory(place).pipe(Effect.orDie);
  const until: Parameters<typeof serveIn>[0]["until"] = (protocol) =>
    watchedProtocol(protocol).pipe(
      Effect.map((watched) => [watched.protocol, untilIdle(stopAfter)(watched)]),
    );
  return {
    serve: (handlers) =>
      directory.pipe(
        Effect.flatMap((served) => serveIn({ directory: served, rpcs, handlers, until })),
        (serving) => once(place, serving),
        Effect.asVoid,
      ),
    ask: (question, { within, whenStopped = "skip" }) =>
      Effect.gen(function* ask() {
        const kept = yield* directory;
        const asked = askedIn(kept, rpcs, question);
        const answer = yield* asked;
        if (Option.isSome(answer)) {
          return answer;
        }
        yield* leaveRunning(main).pipe(Effect.orDie);
        if (whenStopped === "skip") {
          return answer;
        }
        return yield* asked.pipe(
          Effect.repeat({ schedule: Schedule.spaced(RETRY_INTERVAL), until: Option.isSome }),
        );
      }).pipe(Effect.timeoutOption(within), Effect.map(Option.flatten)),
  };
};
