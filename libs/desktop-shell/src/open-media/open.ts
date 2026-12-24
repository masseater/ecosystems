import { Effect, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { chooseFile, openFile, openLink } from "#/media-notes/index.ts";
import type { ApiFailed, Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { runtime } from "#/runtime.ts";

/** @hime5 desktop-shell.open.refused-field */
type Asked = "link" | "file";

/** @hime5 desktop-shell.open.refused */
type Refused = Readonly<{ asked: Asked; message: string }>;

/** @hime5 desktop-shell.open.asking */
type Asking = Readonly<{ registry: AtomRegistry.AtomRegistry; turn: number }>;

/** @hime5 desktop-shell.open.first-turn */
const FIRST = 0;

/** @hime5 desktop-shell.open.one-turn */
const ONE = 1;

/**
 * @hime5 desktop-shell.open.link
 * @internal
 */
export const linkAtom = Atom.make("").pipe(Atom.keepAlive);

/** @hime5 desktop-shell.open.turn */
const turnAtom = Atom.make(FIRST).pipe(Atom.keepAlive);

/**
 * @hime5 desktop-shell.open.refused-atom
 * @internal
 */
export const refusedAtom = Atom.make(Option.none<Refused>()).pipe(Atom.keepAlive);

/** @hime5 desktop-shell.open.current-turn */
const currentTurn: Effect.Effect<Asking, never, AtomRegistry.AtomRegistry> =
  AtomRegistry.AtomRegistry.pipe(
    Effect.map((registry) => ({ registry, turn: registry.get(turnAtom) })),
  );

/** @hime5 desktop-shell.open.next-turn */
const nextTurn: Effect.Effect<Asking, never, AtomRegistry.AtomRegistry> = currentTurn.pipe(
  Effect.map(({ registry, turn }) => {
    registry.set(turnAtom, turn + ONE);
    registry.set(refusedAtom, Option.none());
    return { registry, turn: turn + ONE };
  }),
);

const ifLatest = ({ registry, turn }: Asking, settle: () => void): Effect.Effect<void> =>
  Effect.sync(() => {
    if (registry.get(turnAtom) === turn) {
      settle();
    }
  });

const settled =
  (asking: Asking, asked: Asked) =>
  (open: Effect.Effect<Opened, ApiFailed>): Effect.Effect<void, ApiFailed> =>
    open.pipe(
      Effect.tapError(({ message }) =>
        ifLatest(asking, () => {
          asking.registry.set(refusedAtom, Option.some({ asked, message }));
        }),
      ),
      Effect.flatMap((opened) =>
        ifLatest(asking, () => {
          asking.registry.set(openedAtom, Option.some(opened));
        }),
      ),
    );

/**
 * @hime5 desktop-shell.open.open-link
 * @internal
 */
export const openLinkAtom = runtime.fn((link: string) =>
  nextTurn.pipe(Effect.flatMap((asking) => openLink(link).pipe(settled(asking, "link")))),
);

/**
 * @hime5 desktop-shell.open.open-file
 * @internal
 */
export const openFileAtom = runtime.fn((path: string) =>
  nextTurn.pipe(Effect.flatMap((asking) => openFile(path).pipe(settled(asking, "file")))),
);

const chosenAfter = (before: Asking): Effect.Effect<void, ApiFailed, AtomRegistry.AtomRegistry> => {
  const settle = (
    open: Effect.Effect<Opened, ApiFailed>,
  ): Effect.Effect<void, ApiFailed, AtomRegistry.AtomRegistry> =>
    nextTurn.pipe(
      Effect.flatMap((asking) => open.pipe(settled(asking, "file"))),
      Effect.when(Effect.sync(() => before.registry.get(turnAtom) === before.turn)),
      Effect.asVoid,
    );
  return chooseFile.pipe(
    Effect.matchEffect({
      onFailure: (failure) => failure.pipe(Effect.fail, settle),
      onSuccess: Option.match({
        onNone: () => Effect.void,
        onSome: (opened) => settle(Effect.succeed(opened)),
      }),
    }),
  );
};

/**
 * @hime5 desktop-shell.open.choose-file
 * @internal
 */
export const chooseFileAtom = runtime.fn(() => currentTurn.pipe(Effect.flatMap(chosenAfter)));
