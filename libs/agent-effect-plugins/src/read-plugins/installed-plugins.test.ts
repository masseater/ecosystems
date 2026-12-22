import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Path } from "effect";

import { installedPluginsIn } from "./installed-plugins.ts";

/** @hime5 agent-effect-plugins.test.installed-plugins.installed */
const INSTALLED =
  '{"plugins":{"cogload@masseater":[{"installPath":"/cache/cogload","version":"1","gitCommitSha":"abc"}]}}';

layer(nodeServices)("installedPluginsIn", (it) => {
  it.effect("reads each install of each plugin and nothing when the file is missing", () =>
    Effect.gen(function* reads() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const home = yield* fs.makeTempDirectoryScoped({ prefix: "installed-plugins-" });
      const empty = yield* installedPluginsIn(home);
      const directory = path.join(home, ".claude", "plugins");
      yield* fs.makeDirectory(directory, { recursive: true });
      yield* fs.writeFileString(path.join(directory, "installed_plugins.json"), INSTALLED);
      const found = yield* installedPluginsIn(home);

      expect([empty, found]).toStrictEqual([
        [],
        [{ id: "cogload@masseater", installPath: "/cache/cogload", version: "1", sha: "abc" }],
      ]);
    }).pipe(Effect.scoped),
  );
});
