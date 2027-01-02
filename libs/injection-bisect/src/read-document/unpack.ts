import { Effect, Match, Option, Ref, Stream } from "effect";

import type { ReadError } from "#/document/index.ts";
import { ReadError as Unread, readErrorOf } from "#/document/index.ts";

/** @hime5 injection-bisect.unpack.megabyte */
const MEGABYTE = 1_048_576;

/** @hime5 injection-bisect.unpack.most-megabytes */
const MOST_MEGABYTES = 256;

/** @hime5 injection-bisect.unpack.nothing */
const NOTHING = 0;

/** @hime5 injection-bisect.unpack.too-large */
export const TOO_LARGE = `the document unpacks to more than ${MOST_MEGABYTES} MB`;

type Format = ConstructorParameters<typeof DecompressionStream>[0];

/** @hime5 injection-bisect.unpack.spend */
export type Spend = (bytes: number) => Effect.Effect<void, ReadError>;

/** @hime5 injection-bisect.unpack.budget */
export interface Budget {
  readonly spend: Spend;
  readonly check: (bytes: number) => Effect.Effect<void, ReadError>;
}

const tooLarge = (): Effect.Effect<never, ReadError> =>
  Effect.fail(Unread.make({ reason: TOO_LARGE }));

const budgetOf = (bytes: number): Effect.Effect<Budget> =>
  Effect.map(Ref.make(bytes), (room): Budget => ({
    spend: (amount) =>
      Ref.updateAndGet(room, (left) => left - amount).pipe(
        Effect.flatMap((left) =>
          Effect.fromOption(Option.liftPredicate(left, (rest) => rest >= NOTHING)),
        ),
        Effect.mapError(() => Unread.make({ reason: TOO_LARGE })),
        Effect.asVoid,
      ),
    check: (amount) =>
      Ref.get(room).pipe(
        Effect.flatMap((left) =>
          Match.value(left >= amount).pipe(
            Match.when(true, () => Effect.void),
            Match.when(false, () => tooLarge()),
            Match.exhaustive,
          ),
        ),
      ),
  }));

/** @hime5 injection-bisect.unpack.spending */
export const spending: Effect.Effect<Budget> = budgetOf(MOST_MEGABYTES * MEGABYTE);

export const unpackedStream = (
  packed: Readonly<{ bytes: Uint8Array; format: Format }>,
  spend: Spend,
): Stream.Stream<Uint8Array, ReadError> =>
  Stream.fromReadableStream({
    evaluate: () =>
      new Blob([Uint8Array.from(packed.bytes)])
        .stream()
        .pipeThrough(new DecompressionStream(packed.format)),
    onError: readErrorOf,
  }).pipe(Stream.tap(({ length }) => spend(length)));

export const unpacked = (
  packed: Readonly<{ bytes: Uint8Array; format: Format }>,
  spend: Spend,
): Effect.Effect<Uint8Array, ReadError> => unpackedStream(packed, spend).pipe(Stream.mkUint8Array);
