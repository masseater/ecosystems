import type { Opened } from "#/media-notes/index.ts";

/** Playback time and song length, in seconds. */
export type Position = Readonly<{ current: number; duration: number }>;

/** Controls a media view exposes to read the time, seek and pause or play. */
export type Player = Readonly<{
  time: () => Position;
  seek: (seconds: number) => void;
  toggle: () => void;
}>;

/** Element the player is rendered into together with the media opened in it. */
export type Mount = Readonly<{ stage: HTMLElement; opened: Opened }>;

/**
 * Position before any media has loaded.
 * @hime5 desktop-shell.player.still
 */
export const STILL: Position = { current: 0, duration: 0 };
