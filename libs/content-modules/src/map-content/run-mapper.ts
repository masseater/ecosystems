import { runContentMapper } from "ts-content-mapper";
import type { TransformResult } from "ts-content-mapper";

import type { Request } from "./map-content.ts";

/** @hime5 content-modules.run-mapper.mapped-format */
type MappedFormat = Readonly<{
  name: string;
  transform: (request: Request) => Promise<TransformResult>;
}>;

/** @stability experimental */
export const runMapper = ({ name, transform }: MappedFormat): void => {
  runContentMapper({
    diagnosticSource: name,
    transform: ({ fileName, content }, { positionEncoding }) =>
      transform({ fileName, content, positionEncoding }),
  });
};
