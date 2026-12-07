import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { installedPlugins } from "./installed-plugins.ts";

/**
 * Claude Code's installed plugins file with one install of one plugin.
 * @hime5 node-repo.test.installed-plugins.installed
 */
const INSTALLED =
  '{"plugins":{"cogload@masseater":[{"installPath":"/cache/cogload","version":"1","gitCommitSha":"abc"}]}}';

layer(nodeServices)("installedPlugins", (it) => {
  it.effect("reads each install of each plugin and nothing when the file is missing", () =>
    Effect.gen(function* reads() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "installed-plugins-" });
      const empty = yield* installedPlugins(home);
      const directory = path.join(home, ".claude", "plugins");
      yield* fs.makeDirectory(directory, { recursive: true });
      yield* fs.writeFileString(path.join(directory, "installed_plugins.json"), INSTALLED);
      const found = yield* installedPlugins(home);

      expect([empty, found]).toStrictEqual([
        [],
        [{ id: "cogload@masseater", installPath: "/cache/cogload", version: "1", sha: "abc" }],
      ]);
    }).pipe(Effect.scoped),
  );
});
