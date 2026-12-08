import { Effect, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { chooseFile, openFile, openLink } from "#/media-notes/index.ts";
import type { Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { runtime } from "#/runtime.ts";

/**
 * @hime5 desktop-shell.open.link
 * @internal
 */
export const linkAtom = Atom.make("").pipe(Atom.keepAlive);

const shown = (
  opened: Option.Option<Opened>,
): Effect.Effect<void, never, AtomRegistry.AtomRegistry> =>
  AtomRegistry.AtomRegistry.pipe(
    Effect.flatMap((registry) =>
      Effect.sync(() => {
        if (Option.isSome(opened)) {
          registry.set(openedAtom, opened);
        }
      }),
    ),
  );

/**
 * @hime5 desktop-shell.open.open-link
 * @internal
 */
export const openLinkAtom = runtime.fn((link: string) =>
  openLink(link).pipe(Effect.asSome, Effect.flatMap(shown)),
);

/**
 * @hime5 desktop-shell.open.open-file
 * @internal
 */
export const openFileAtom = runtime.fn((path: string) =>
  openFile(path).pipe(Effect.asSome, Effect.flatMap(shown)),
);

/**
 * @hime5 desktop-shell.open.choose-file
 * @internal
 */
export const chooseFileAtom = runtime.fn(() => chooseFile.pipe(Effect.flatMap(shown)));
