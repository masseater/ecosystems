/** @hime5 react-ui.inline-edge.edges */
export const INLINE_EDGE = { start: "start", end: "end" } as const;

export type InlineEdge = (typeof INLINE_EDGE)[keyof typeof INLINE_EDGE];
