import { Schema } from "effect";

import type { Opened } from "#/media-notes/media-protocol.ts";

/** @hime5 desktop-shell.player.position-schema */
export const PositionSchema = Schema.Struct({ current: Schema.Finite, duration: Schema.Finite });

/** @hime5 desktop-shell.player.position */
export type Position = typeof PositionSchema.Type;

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
