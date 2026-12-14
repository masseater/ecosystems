import { Effect, Option } from "effect";

import { registerContentImport } from "../hooks.ts";
import type { ContentImport } from "../plugin.ts";

export const content: ContentImport = {
  name: "upper",
  extension: ".upper",
  load: ({ content: text }) =>
    Effect.sleep("1 millis").pipe(
      Effect.as({
        code: `export default ${JSON.stringify(text.toUpperCase())};\n`,
        declaration: Option.none(),
        watchFiles: [],
      }),
    ),
};

registerContentImport(content, import.meta.url);
