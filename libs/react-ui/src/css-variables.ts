/** @hime5 react-ui.css-variables.css-variables */
export type CssVariables = Readonly<Record<`--${string}`, number | string>>;

declare module "react" {
  interface CSSProperties extends Partial<CssVariables> {}
}
