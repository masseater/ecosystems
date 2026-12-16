import { String as Str, pipe } from "effect";

export const escapeAttribute = (value: string): string =>
  pipe(
    value,
    Str.replaceAll("&", "&amp;"),
    Str.replaceAll('"', "&quot;"),
    Str.replaceAll("<", "&lt;"),
  );
