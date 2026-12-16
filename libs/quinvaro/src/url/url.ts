import { Option, pipe } from "effect";

export const hostOf = (url: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(url, (candidate) => URL.canParse(candidate)),
    Option.map((parsed) => new URL(parsed).host),
  );
