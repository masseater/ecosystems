import { Option, pipe } from "effect";

import type { Project, ScriptLanguage, Source } from "#/config/index.ts";
import { sourceView } from "#/native/index.ts";
import type { Native } from "#/native/index.ts";
import { sourceOf } from "#/source/index.ts";

export const projectOf = (root: string, addon: Native): Project => {
  const parsed = new Map<string, Option.Option<Source>>();
  const read = (file: string): Option.Option<string> =>
    Option.fromNullishOr(addon.readText(root, file));
  const parse = (file: string): Option.Option<Source> => {
    const source = pipe(
      read(file),
      Option.map((text) => sourceOf(sourceView(addon.parseText(text)))),
    );
    parsed.set(file, source);
    return source;
  };
  return {
    root,
    exists: (file) => addon.pathExists(root, file),
    read,
    parse: (file) => Option.getOrElse(Option.fromNullishOr(parsed.get(file)), () => parse(file)),
  };
};

export const scriptParser =
  (addon: Native) =>
  (language: ScriptLanguage, text: string): Source =>
    sourceOf(sourceView(addon.parseScript(language, text)));
