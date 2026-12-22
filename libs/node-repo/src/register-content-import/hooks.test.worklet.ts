import { Effect, Option, Schema, String as Str } from "effect";

import type { contentImport } from "#/import-content/index.ts";

import { registerContentImport } from "./hooks.ts";

type ContentImport = Parameters<typeof contentImport>[0];

const encodeText = Schema.encodeEffect(Schema.fromJsonString(Schema.String));

const moduleOf = (json: string): Effect.Success<ReturnType<ContentImport["load"]>> => ({
  code: `export default ${json};\n`,
  declaration: Option.none(),
  watchFiles: [],
});

/** @hime5 node-repo.test.register-content-import.content */
export const content: ContentImport = {
  name: "upper",
  extension: ".upper",
  load: ({ content: text }) =>
    encodeText(Str.toUpperCase(text)).pipe(
      Effect.delay("1 millis"),
      Effect.map(moduleOf),
      Effect.orDie,
    ),
};

registerContentImport(content, import.meta.url);
