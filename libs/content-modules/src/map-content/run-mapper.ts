import { Effect, flow } from "effect";
import { runContentMapper } from "ts-content-mapper";
import type { TransformResult } from "ts-content-mapper";

import { runNow } from "#/run-now.ts";

import type { Request } from "./map-content.ts";

/** @hime5 content-modules.run-mapper.mapped-format */
type MappedFormat = Readonly<{
  name: string;
  transform: (request: Request) => Promise<TransformResult>;
}>;

const answering = ({ name, transform }: MappedFormat): Effect.Effect<void> =>
  Effect.sync(() => {
    runContentMapper({
      diagnosticSource: name,
      transform: ({ fileName, content }, { positionEncoding }) =>
        transform({ fileName, content, positionEncoding }),
    });
  });

/** @stability experimental */
export const runMapper = flow(answering, (answers) => {
  runNow(answers);
});
