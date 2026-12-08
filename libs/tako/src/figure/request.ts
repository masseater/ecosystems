import { Schema } from "effect";

/** @hime5 tako.request.theme-by-name */
export const THEME = { light: "light", dark: "dark" } as const;

/** @hime5 tako.request.themes */
export const THEMES = [THEME.light, THEME.dark] as const;

/** @hime5 tako.request.format-by-name */
export const FORMAT = { svg: "svg", pdf: "pdf" } as const;

/** @hime5 tako.request.formats */
export const FORMATS = [FORMAT.svg, FORMAT.pdf] as const;

/** @hime5 tako.request.theme-schema */
const ThemeSchema = Schema.Literals(THEMES);

/** @hime5 tako.request.format-schema */
const FormatSchema = Schema.Literals(FORMATS);

export type Theme = typeof ThemeSchema.Type;

export type Format = typeof FormatSchema.Type;

/** @hime5 tako.request.rendered */
export type Rendered = Uint8Array;

/** @hime5 tako.request.render-request */
export interface RenderRequest {
  readonly file: string;
  readonly theme: Theme;
  readonly format: Format;
}
