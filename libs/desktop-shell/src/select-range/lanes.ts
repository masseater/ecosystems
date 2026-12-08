/**
 * Strip at the top of the timeline where marked spans are drawn.
 * @hime5 desktop-shell.lanes.mark-lane
 */
export const MARK_LANE = { y: "0%", height: "22%" };

/**
 * Taller strip below the marks where guessed playing spans are drawn.
 * @hime5 desktop-shell.lanes.play-lane
 */
export const PLAY_LANE = { y: "30%", height: "70%" };

/**
 * Full height of the timeline, used for the selected range.
 * @hime5 desktop-shell.lanes.whole-lane
 */
export const WHOLE_LANE = { y: "0%", height: "100%" };

/**
 * Shortest length in seconds a selection is drawn with, so a point selection stays visible.
 * @hime5 desktop-shell.lanes.head-seconds
 */
export const HEAD = 0.25;
