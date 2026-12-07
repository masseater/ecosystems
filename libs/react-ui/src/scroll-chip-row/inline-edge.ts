/**
 * The two ends of the chip row along the reading direction, naming where an arrow sits and which
 * way it scrolls.
 * @hime5 react-ui.inline-edge.edges
 */
export const INLINE_EDGE = { start: "start", end: "end" } as const;

/** One end of the chip row along the reading direction. */
export type InlineEdge = (typeof INLINE_EDGE)[keyof typeof INLINE_EDGE];
