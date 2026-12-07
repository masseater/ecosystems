import { cacheRootEffect } from "@r_masseater/node-repo/cache";
import { runMain } from "@r_masseater/node-repo/node-main";
import { Effect, pipe } from "effect";

import { writeGenreTables } from "#/presets/index.ts";

runMain("build-genre-tables")(
  pipe(cacheRootEffect(["fumx", "chordonomicon"]), Effect.flatMap(writeGenreTables)),
);
