/** @hime5 react-ui.inline-edge.edges The two ends of the chip row along the reading direction, naming where an arrow sits and which way it scrolls. */
export const INLINE_EDGE = { start: "start", end: "end" } as const;

export type InlineEdge = (typeof INLINE_EDGE)[keyof typeof INLINE_EDGE];
