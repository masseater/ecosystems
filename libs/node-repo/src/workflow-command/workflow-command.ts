import { String as Str, flow } from "effect";

/** @internal */
export const escapedMessage: (text: string) => string = flow(
  Str.replaceAll("%", "%25"),
  Str.replaceAll("\r", "%0D"),
  Str.replaceAll("\n", "%0A"),
);
