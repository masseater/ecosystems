import { useAtomSet, useAtomValue } from "@effect/atom-react";
import { Option } from "effect";
import { useCallback } from "react";
import type { ReactNode } from "react";

import { keyOf, openedAtom } from "#/media/index.ts";
import { stageAtom, usePlayer } from "#/play-media/player.ts";

/**
 * Classes that make the embedded iframe or video fill the stage without borders, letterboxing
 * video.
 * @hime5 desktop-shell.media-player.frame
 */
const FRAME =
  "size-full [&>iframe]:size-full [&>iframe]:border-0 [&>video]:size-full [&>video]:object-contain";

/** Element the player mounts into, registering itself while attached. */
const Stage = (): ReactNode => {
  const setStage = useAtomSet(stageAtom);
  usePlayer();
  const attach = useCallback(
    (stage: HTMLElement | null): (() => void) => {
      setStage(Option.fromNullishOr(stage));
      return () => {
        setStage(Option.none());
      };
    },
    [setStage],
  );
  return (
    <div className="size-full">
      <div ref={attach} className={FRAME} />
    </div>
  );
};

/**
 * Video-shaped frame showing the opened media, remounted whenever another source or location opens.
 */
export const MediaPlayer = (): ReactNode =>
  Option.match(useAtomValue(openedAtom), {
    onNone: () => false,
    onSome: ({ media, location }) => (
      <div className="aspect-video w-full overflow-hidden rounded-md bg-black">
        <Stage key={`${keyOf(media.source)}:${location}`} />
      </div>
    ),
  });
