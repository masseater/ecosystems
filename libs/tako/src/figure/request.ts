import { Schema } from "effect";

/** @hime5 tako.request.theme-by-name Figure color themes keyed by themselves, so a request names its theme rather than spelling it. */
export const THEME = { light: "light", dark: "dark" } as const;

/** @hime5 tako.request.themes Color themes a figure can be rendered in. */
export const THEMES = [THEME.light, THEME.dark] as const;

/** @hime5 tako.request.format-by-name Figure output formats keyed by themselves, so a request names its format rather than spelling it. */
export const FORMAT = { svg: "svg", pdf: "pdf" } as const;

/** @hime5 tako.request.formats Output file formats a figure can be rendered to. */
export const FORMATS = [FORMAT.svg, FORMAT.pdf] as const;

const ThemeSchema = Schema.Literals(THEMES);

const FormatSchema = Schema.Literals(FORMATS);

export type Theme = typeof ThemeSchema.Type;

export type Format = typeof FormatSchema.Type;

export type Rendered = Uint8Array;

export interface RenderRequest {
  readonly file: string;
  readonly theme: Theme;
  readonly format: Format;
}
