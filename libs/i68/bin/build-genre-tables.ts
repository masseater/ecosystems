import { runMain } from "@r_masseater/masseater-utils/node-main";
import { Effect, pipe } from "effect";

import { writeGenreTables } from "#/app/presets/features/build-style-table/index.ts";
import { tableCache } from "#/shared/lib/cache.ts";

runMain("build-genre-tables")(pipe(tableCache(), Effect.flatMap(writeGenreTables)));
