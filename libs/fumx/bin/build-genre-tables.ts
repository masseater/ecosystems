import { cacheRootEffect } from "@r_masseater/masseater-utils/cache";
import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Effect, pipe } from "effect";

import { writeGenreTables } from "#/app/presets/features/build-style-table/index.ts";

runMain("build-genre-tables")(
  pipe(cacheRootEffect(["fumx", "chordonomicon"]), Effect.flatMap(writeGenreTables)),
);
