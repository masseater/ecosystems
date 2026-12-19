import { String as Str } from "effect";

/** @hime5 agent-effect-plugins.patch-file-name.unsynced-characters */
const UNSYNCED_CHARACTERS = /[^A-Za-z0-9_.-]/gu;

export const patchFileName = (name: string): string =>
  Str.replaceAll(UNSYNCED_CHARACTERS, "-")(name);
