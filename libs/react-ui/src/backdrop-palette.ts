/** @hime5 react-ui.backdrop-palette.colors */
const BACKDROP_COLORS = {
  base: "#ffffff",
  sky: "#dbeafe",
  pink: "#fbcfe8",
  amber: "#fef3c7",
  indigo: "#c7d2fe",
  mint: "#d1fae5",
} as const;

export const backdropPalette = (): typeof BACKDROP_COLORS => BACKDROP_COLORS;

/** @hime5 react-ui.backdrop-palette.style-hash */
const BACKDROP_STYLE_HASH = "'sha256-03H/EKQ3LJuQsQVJzaVxXiTovqZXv4fPdrGh2+TOZOc='";

export const backdropStyleHash = (): string => BACKDROP_STYLE_HASH;
