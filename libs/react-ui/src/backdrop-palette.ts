/**
 * Pastel colors of the animated page backdrop shader.
 * @hime5 react-ui.backdrop-palette.colors
 */
export const backdropPalette = {
  base: "#ffffff",
  sky: "#dbeafe",
  pink: "#fbcfe8",
  amber: "#fef3c7",
  indigo: "#c7d2fe",
  mint: "#d1fae5",
} as const;

/**
 * Content-Security-Policy hash of the style Paper Shaders injects, so the policy can allow it
 * without unsafe-inline.
 * @hime5 react-ui.backdrop-palette.style-hash
 */
export const BACKDROP_STYLE_HASH = "'sha256-03H/EKQ3LJuQsQVJzaVxXiTovqZXv4fPdrGh2+TOZOc='";
