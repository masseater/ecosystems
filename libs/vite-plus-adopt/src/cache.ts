import { localDirectory } from "@r_masseater/node-repo/local-state";
import { Effect } from "effect";
import type { FileSystem, Path } from "effect";

import { toolFailed } from "./errors.ts";
import type { VpToolsError } from "./errors.ts";

/** @internal */
export const vpaCacheDirectory = (
  subdirectory: string,
): Effect.Effect<string, VpToolsError, FileSystem.FileSystem | Path.Path> =>
  localDirectory({ owner: "vpa", name: subdirectory }).pipe(
    Effect.mapError(toolFailed("cache directory")),
  );
