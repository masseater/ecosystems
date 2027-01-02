import { Effect, flow } from "effect";
import type { TransformResult } from "ts-content-mapper";
import type { Plugin } from "vite-plus";

import { mapContent } from "#/map-content/index.ts";
import { read } from "#/read-format/index.ts";
import type { Format } from "#/read-format/index.ts";
import { runNow } from "#/run-now.ts";

import { registerFormat } from "./import-in-node/index.ts";
import { vitePlugin } from "./import-in-vite/index.ts";

type Request = Parameters<typeof mapContent>[0];

/** @hime5 content-modules.define-format.defined-format */
type DefinedFormat = Readonly<{
  name: string;
  vite: () => Plugin;
  register: (module: string) => void;
  transform: (request: Request) => Promise<TransformResult>;
}>;

const mapped = Effect.fn(function* mapped(format: Format, request: Request) {
  const { reading } = yield* read(format, { path: request.fileName, content: request.content });
  return mapContent(request, format, reading);
});

const transformed = flow(mapped, Effect.runPromise);

const registered = flow(registerFormat, (registration) => {
  runNow(registration);
});

/** @stability experimental */
export const defineFormat = (format: Format): DefinedFormat => ({
  name: format.name,
  vite: () => vitePlugin(format),
  register: (module): void => {
    registered(format, module);
  },
  transform: (request): Promise<TransformResult> => transformed(format, request),
});
