import { Effect, Option } from "effect";
import { Atom, AtomRegistry } from "effect/reactivity";

import { chooseFile, openFile, openLink } from "#/media-notes/index.ts";
import type { Opened } from "#/media-notes/index.ts";
import { openedAtom } from "#/media/index.ts";
import { runtime } from "#/runtime.ts";

/**
 * Text the user is typing into the field for a media link, kept while no component reads it.
 * @internal
 * @hime5 desktop-shell.open.link
 */
export const linkAtom = Atom.make("").pipe(Atom.keepAlive);

/** Makes the media just opened the current one, leaving the current one when nothing was chosen. */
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
 * Opens the media at a web link and shows it in the player.
 * @internal
 * @hime5 desktop-shell.open.open-link
 */
export const openLinkAtom = runtime.fn((link: string) =>
  openLink(link).pipe(Effect.asSome, Effect.flatMap(shown)),
);

/**
 * Opens a local media file at a path and shows it in the player.
 * @internal
 * @hime5 desktop-shell.open.open-file
 */
export const openFileAtom = runtime.fn((path: string) =>
  openFile(path).pipe(Effect.asSome, Effect.flatMap(shown)),
);

/**
 * Lets the user pick a local media file in a dialog and shows it, doing nothing when the dialog is
 * cancelled.
 * @internal
 * @hime5 desktop-shell.open.choose-file
 */
export const chooseFileAtom = runtime.fn(() => chooseFile.pipe(Effect.flatMap(shown)));
