import { Effect, MutableRef, Option } from "effect";
import type { Scope } from "effect";

import type { Opened } from "#/media-notes/media-protocol.ts";
import { pageOf } from "#/media/media.ts";
import { STILL } from "#/player.ts";
import type { Mount, Player } from "#/player.ts";

/** @hime5 desktop-shell.soundcloud.progress */
type Progress = Readonly<{ currentPosition: number }>;

/** @hime5 desktop-shell.soundcloud.widget */
type Widget = Readonly<{
  bind: (event: string, listener: (progress: Progress) => void) => void;
  getDuration: (callback: (milliseconds: number) => void) => void;
  seekTo: (milliseconds: number) => void;
  toggle: () => void;
}>;

/** @hime5 desktop-shell.soundcloud.widget-api */
type WidgetApi = Readonly<{
  Widget: ((element: HTMLElement) => Widget) &
    Readonly<{ Events: Readonly<{ READY: string; PLAY_PROGRESS: string }> }>;
}>;

declare global {
  const SC: WidgetApi;
}

/** @hime5 desktop-shell.soundcloud.milliseconds */
const MILLISECONDS = 1000;

const widgetUrl = ({ media, location }: Opened): string =>
  `https://w.soundcloud.com/player/?${new URLSearchParams({
    url: Option.getOrElse(pageOf(media.source), () => location),
    visual: "true",
    auto_play: "false",
    show_comments: "false",
  }).toString()}`;

const framed = ({ stage, opened }: Mount): Effect.Effect<HTMLIFrameElement> =>
  Effect.sync(() => {
    const iframe = document.createElement("iframe");
    iframe.src = widgetUrl(opened);
    iframe.allow = "autoplay";
    iframe.title = "SoundCloud";
    stage.replaceChildren(iframe);
    return iframe;
  });

const cleared = ({ stage }: Mount): Effect.Effect<void> =>
  Effect.sync(() => {
    stage.replaceChildren();
  });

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

export const mountSoundcloud = (mount: Mount): Effect.Effect<Player, never, Scope.Scope> =>
  Effect.acquireRelease(framed(mount), () => cleared(mount)).pipe(
    Effect.flatMap((frame) => ready({ frame })),
  );
