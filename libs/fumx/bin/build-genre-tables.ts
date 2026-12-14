import { enableCompileCache } from "node:module";

enableCompileCache();

const { cacheRootEffect } = await import("@r_masseater/node-repo/cache");
const { runMain } = await import("@r_masseater/node-repo/node-main");
const { Effect, pipe } = await import("effect");
const { writeGenreTables } = await import("#/presets/index.ts");

runMain("build-genre-tables")(
  pipe(cacheRootEffect(["fumx", "chordonomicon"]), Effect.andThen(writeGenreTables)),
);
