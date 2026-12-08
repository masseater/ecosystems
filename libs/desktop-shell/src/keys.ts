import { Array as Arr, pipe } from "effect";

/**
 * Elements that take keyboard input themselves, where shortcuts must not fire.
 * @hime5 desktop-shell.keys.field-selector
 */
const FIELD = "input, textarea, select, button, [contenteditable]";

/**
 * Event flags that mean a key belongs to a system shortcut or an input method.
 * @hime5 desktop-shell.keys.modifiers
 */
const MODIFIERS = ["ctrlKey", "metaKey", "altKey", "isComposing"] as const;

/** Tells whether a key was pressed while typing in a form control. */
const inField = ({ target }: KeyboardEvent): boolean =>
  target instanceof Element && target.closest(FIELD) !== null;

/** Decides whether a key press should be left alone by the app's shortcuts. */
export const ignoredKey = (event: KeyboardEvent): boolean =>
  pipe(
    MODIFIERS,
    Arr.some((key) => event[key]),
  ) || inField(event);
