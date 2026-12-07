import { Effect, MutableRef, Option } from "effect";
import type { Scope } from "effect";

import type { Opened } from "#/media-notes/index.ts";
import { pageOf } from "#/media/index.ts";
import { STILL } from "#/player.ts";
import type { Mount, Player } from "#/player.ts";

/** Playback position the SoundCloud widget reports, in milliseconds. */
type Progress = Readonly<{ currentPosition: number }>;

/** Part of the SoundCloud widget API used to follow progress, read duration, seek and toggle. */
type Widget = Readonly<{
  bind: (event: string, listener: (progress: Progress) => void) => void;
  getDuration: (callback: (milliseconds: number) => void) => void;
  seekTo: (milliseconds: number) => void;
  toggle: () => void;
}>;

/** Global SoundCloud widget script, which wraps an iframe and names the events it emits. */
type WidgetApi = Readonly<{
  Widget: ((element: HTMLElement) => Widget) &
    Readonly<{ Events: Readonly<{ READY: string; PLAY_PROGRESS: string }> }>;
}>;

declare global {
  const SC: WidgetApi;
}

/**
 * Milliseconds in a second, converting between the widget's units and the player's seconds.
 * @hime5 desktop-shell.soundcloud.milliseconds
 */
const MILLISECONDS = 1000;

/** Address of the SoundCloud embed for the opened track, with autoplay and comments off. */
const widgetUrl = ({ media, location }: Opened): string =>
  `https://w.soundcloud.com/player/?${new URLSearchParams({
    url: Option.getOrElse(pageOf(media.source), () => location),
    visual: "true",
    auto_play: "false",
    show_comments: "false",
  }).toString()}`;

/** Puts the SoundCloud widget iframe onto the stage. */
const framed = ({ stage, opened }: Mount): Effect.Effect<HTMLIFrameElement> =>
  Effect.sync(() => {
    const iframe = document.createElement("iframe");
    iframe.src = widgetUrl(opened);
    iframe.allow = "autoplay";
    iframe.title = "SoundCloud";
    stage.replaceChildren(iframe);
    return iframe;
  });

/** Empties the stage when SoundCloud playback ends. */
const cleared = ({ stage }: Mount): Effect.Effect<void> =>
  Effect.sync(() => {
    stage.replaceChildren();
  });

/**
 * Waits until the widget is ready and knows the duration, then controls it as a player that tracks
 * progress.
 */
const ready = ({ frame }: Readonly<{ frame: HTMLElement }>): Effect.Effect<Player> =>
  Effect.callback((resume) => {
    const widget = SC.Widget(frame);
    const position = MutableRef.make(STILL);
    widget.bind(SC.Widget.Events.PLAY_PROGRESS, ({ currentPosition }) => {
      MutableRef.update(position, (now) => ({ ...now, current: currentPosition / MILLISECONDS }));
    });
    widget.bind(SC.Widget.Events.READY, () => {
      widget.getDuration((milliseconds) => {
        MutableRef.update(position, (now) => ({ ...now, duration: milliseconds / MILLISECONDS }));
        resume(
          Effect.succeed({
            time: () => MutableRef.get(position),
            seek: (seconds: number) => {
              widget.seekTo(seconds * MILLISECONDS);
              MutableRef.update(position, (now) => ({ ...now, current: seconds }));
            },
            toggle: () => {
              widget.toggle();
            },
          }),
        );
      });
    });
  });

/** Embeds a SoundCloud track on the stage and controls it as a player. */
export const mountSoundcloud = (mount: Mount): Effect.Effect<Player, never, Scope.Scope> =>
  Effect.acquireRelease(framed(mount), () => cleared(mount)).pipe(
    Effect.flatMap((frame) => ready({ frame })),
  );
