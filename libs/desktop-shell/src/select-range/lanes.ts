/** @hime5 desktop-shell.lanes.lane */
export type Lane = Readonly<{ y: string; height: string }>;

/** @hime5 desktop-shell.lanes.mark-lane */
export const MARK_LANE: Lane = { y: "0%", height: "22%" };

/** @hime5 desktop-shell.lanes.play-lane */
export const PLAY_LANE: Lane = { y: "30%", height: "70%" };

/** @hime5 desktop-shell.lanes.whole-lane */
export const WHOLE_LANE: Lane = { y: "0%", height: "100%" };

/** @hime5 desktop-shell.lanes.head-seconds */
export const HEAD = 0.25;
