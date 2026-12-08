import type { Opened } from "#/media-notes/index.ts";

export type Position = Readonly<{ current: number; duration: number }>;

export type Player = Readonly<{
  time: () => Position;
  seek: (seconds: number) => void;
  toggle: () => void;
}>;

export type Mount = Readonly<{ stage: HTMLElement; opened: Opened }>;

/** @hime5 desktop-shell.player.still Position before any media has loaded. */
export const STILL: Position = { current: 0, duration: 0 };
