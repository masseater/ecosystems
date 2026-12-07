import { Schema } from "effect";

export const THEMES = ["light", "dark"] as const;

export const FORMATS = ["svg", "pdf"] as const;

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
