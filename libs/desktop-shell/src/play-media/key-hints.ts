import { Array as Arr, Schema, pipe } from "effect";
import type { View } from "effect/ui";
import type { Html } from "effect/ui/html";

/** @hime5 desktop-shell.key-hints.hint-schema */
export const HintSchema = Schema.Struct({ key: Schema.String, meaning: Schema.String });

/** @hime5 desktop-shell.key-hints.hint */
export type Hint = typeof HintSchema.Type;

/** @hime5 desktop-shell.key-hints.hints */
const HINTS: readonly Hint[] = [
  { key: "M", meaning: "始点・終点" },
  { key: "Space", meaning: "再生・一時停止" },
];

/** @internal */
export const KeyHints = <Msg>(html: Html.H<Msg>, hints: readonly Hint[]): View.Content<Msg> =>
  html.p.class("dsh-key-hints").children(
    pipe(
      [...HINTS, ...hints],
      Arr.map(({ key, meaning }) => html.span.key(key).children(html.kbd.children(key), meaning)),
    ),
  );
