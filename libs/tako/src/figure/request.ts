import { Schema } from "effect";

/**
 * Figure color themes keyed by themselves, so a request names its theme rather than spelling it.
 * @hime5 tako.request.theme-by-name
 */
export const THEME = { light: "light", dark: "dark" } as const;

/**
 * Color themes a figure can be rendered in.
 * @hime5 tako.request.themes
 */
export const THEMES = [THEME.light, THEME.dark] as const;

/**
 * Figure output formats keyed by themselves, so a request names its format rather than spelling it.
 * @hime5 tako.request.format-by-name
 */
export const FORMAT = { svg: "svg", pdf: "pdf" } as const;

/**
 * Output file formats a figure can be rendered to.
 * @hime5 tako.request.formats
 */
export const FORMATS = [FORMAT.svg, FORMAT.pdf] as const;

/** Validates a requested figure theme against the supported ones. */
const ThemeSchema = Schema.Literals(THEMES);

/** Validates a requested figure output format against the supported ones. */
const FormatSchema = Schema.Literals(FORMATS);

/** One of the color themes a figure is rendered in. */
export type Theme = typeof ThemeSchema.Type;

/** One of the output formats a figure is rendered to. */
export type Format = typeof FormatSchema.Type;

/** Bytes of a rendered figure file. */
export type Rendered = Uint8Array;

/** Request to render one figure source file in a theme and output format. */
export interface RenderRequest {
  readonly file: string;
  readonly theme: Theme;
  readonly format: Format;
}
