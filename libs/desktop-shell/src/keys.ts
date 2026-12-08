import { Array as Arr, pipe } from "effect";

/** @hime5 desktop-shell.keys.field-selector */
const FIELD = "input, textarea, select, button, [contenteditable]";

/** @hime5 desktop-shell.keys.modifiers */
const MODIFIERS = ["ctrlKey", "metaKey", "altKey", "isComposing"] as const;

const inField = ({ target }: KeyboardEvent): boolean =>
  target instanceof Element && target.closest(FIELD) !== null;

export const ignoredKey = (event: KeyboardEvent): boolean =>
  pipe(
    MODIFIERS,
    Arr.some((key) => event[key]),
  ) || inField(event);
