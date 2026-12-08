import { Array as Arr, pipe } from "effect";

/** @hime5 desktop-shell.keys.field-selector Elements that take keyboard input themselves, where shortcuts must not fire. */
const FIELD = "input, textarea, select, button, [contenteditable]";

/** @hime5 desktop-shell.keys.modifiers Event flags that mean a key belongs to a system shortcut or an input method. */
const MODIFIERS = ["ctrlKey", "metaKey", "altKey", "isComposing"] as const;

const inField = ({ target }: KeyboardEvent): boolean =>
  target instanceof Element && target.closest(FIELD) !== null;

export const ignoredKey = (event: KeyboardEvent): boolean =>
  pipe(
    MODIFIERS,
    Arr.some((key) => event[key]),
  ) || inField(event);
