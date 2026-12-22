import { Effect } from "effect";

import { copiesOf } from "#/find-copies/index.ts";
import type { Output } from "#/generated-file/index.ts";
import type { UnsupportedSchema } from "#/refuse-schema/index.ts";

import { rustSource } from "./rust-source.ts";
import type { Definitions } from "./rust-source.ts";

/** @stability experimental */
export const rust = ({
  output,
  ...definitions
}: Definitions & Readonly<{ output: URL }>): Output<UnsupportedSchema> => ({
  output,
  generated: (header) =>
    rustSource(header, definitions).pipe(
      Effect.map(({ source, names }) => ({ source, copies: (file) => copiesOf(file, names) })),
    ),
});
