import { Clock, Duration, Effect, Ref, Schedule } from "effect";
import { RpcServer } from "effect/rpc";

/** @hime5 local-rpc-server.activity.longest-check */
const LONGEST_CHECK = Duration.fromInputUnsafe("1 minute");

/** @hime5 local-rpc-server.activity.nobody */
const NOBODY = 0;

type Protocol = (typeof RpcServer.Protocol)["Service"];

/** @hime5 local-rpc-server.activity.watched */
type Watched = Readonly<{ protocol: Protocol; lastAsked: Ref.Ref<number> }>;

/** @internal */
export const watchedProtocol = (protocol: Protocol): Effect.Effect<Watched> =>
  Effect.gen(function* watched() {
    const started = yield* Clock.currentTimeMillis;
    const lastAsked = yield* Ref.make(started);
    const asked = Clock.currentTimeMillis.pipe(Effect.flatMap((now) => Ref.set(lastAsked, now)));
    return {
      lastAsked,
      protocol: RpcServer.Protocol.of({
        ...protocol,
        run: (answer) =>
          protocol.run((clientId, message) =>
            asked.pipe(Effect.andThen(answer(clientId, message))),
          ),
      }),
    };
  });

/** @internal */
export const untilIdle =
  (stopAfter: Duration.Input) =>
  ({ protocol, lastAsked }: Watched): Effect.Effect<void> => {
    const limit = Duration.fromInputUnsafe(stopAfter);
    const interval = limit.pipe(Duration.min(LONGEST_CHECK));
    const isIdle = Effect.gen(function* idle() {
      const clients = yield* protocol.clientIds;
      const now = yield* Clock.currentTimeMillis;
      const last = yield* Ref.get(lastAsked);
      return clients.size === NOBODY && now - last >= Duration.toMillis(limit);
    });
    return isIdle.pipe(
      Effect.repeat({
        schedule: Schedule.spaced(interval),
        until: (idle) => idle,
      }),
      Effect.asVoid,
    );
  };
