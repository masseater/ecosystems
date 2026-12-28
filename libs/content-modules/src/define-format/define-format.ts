import { Effect } from "effect";
import type { TransformResult } from "ts-content-mapper";
import type { Plugin } from "vite-plus";

import { registerFormat } from "#/import-in-node/index.ts";
import { vitePlugin } from "#/import-in-vite/index.ts";
import { mapContent } from "#/map-content/index.ts";
import { read } from "#/read-format/index.ts";
import type { Format } from "#/read-format/index.ts";

type Request = Parameters<typeof mapContent>[0];

/** @hime5 content-modules.define-format.defined-format */
type DefinedFormat = Readonly<{
  name: string;
  vite: () => Plugin;
  register: (module: string) => void;
  transform: (request: Request) => Promise<TransformResult>;
}>;

/** @stability experimental */
export const defineFormat = (format: Format): DefinedFormat => ({
  name: format.name,
  vite: () => vitePlugin(format),
  register: (module): void => {
    registerFormat(format, module);
  },
  transform: (request): Promise<TransformResult> =>
    Effect.runPromise(
      read(format, { path: request.fileName, content: request.content }).pipe(
        Effect.map(({ reading }) => mapContent(request, format, reading)),
      ),
    ),
});
