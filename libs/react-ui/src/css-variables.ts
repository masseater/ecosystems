/** Custom properties set from inline styles, keyed by their double-dash names. */
export type CssVariables = Readonly<Record<`--${string}`, number | string>>;

declare module "react" {
  /** Lets React inline styles accept custom properties alongside the standard ones. */
  interface CSSProperties extends Partial<CssVariables> {}
}
