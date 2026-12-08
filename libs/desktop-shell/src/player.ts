import type { Opened } from "#/media-notes/index.ts";

/** @hime5 desktop-shell.player.position */
export type Position = Readonly<{ current: number; duration: number }>;

/** @hime5 desktop-shell.player.player */
export type Player = Readonly<{
  time: () => Position;
  seek: (seconds: number) => void;
  toggle: () => void;
}>;

/** @hime5 desktop-shell.player.mount */
export type Mount = Readonly<{ stage: HTMLElement; opened: Opened }>;

/** @hime5 desktop-shell.player.still */
export const STILL: Position = { current: 0, duration: 0 };
