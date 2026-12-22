import { Effect } from "effect";

import type { Output } from "#/generated-file/index.ts";
import type { UnsupportedSchema } from "#/refuse-schema/index.ts";

import { csharpSource } from "./csharp-source.ts";
import type { Definitions } from "./csharp-source.ts";

/** @stability experimental */
export const csharp = ({
  output,
  ...definitions
}: Definitions & Readonly<{ output: URL }>): Output<UnsupportedSchema> => ({
  output,
  generated: (header) =>
    csharpSource(header, definitions).pipe(
      Effect.map((source) => ({ source, copies: () => Effect.succeed([]) })),
    ),
});
