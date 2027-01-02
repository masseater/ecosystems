import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Effect, Stream } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { expect } from "vite-plus/test";

import { SPOOL_ENV } from "./tally.ts";

/** @hime5 node-repo.test.usage.import.success */
const SUCCESS = 0;

layer(nodeServices)("usage entry import", (it) => {
  it.effect("does not load node:sqlite in a new process", () =>
    Effect.gen(function* loaded() {
      const entry = new URL("../usage.ts", import.meta.url).href;
      const script = `import { registerHooks } from "node:module";
const loaded = [];
registerHooks({
  load(url, context, nextLoad) {
    if (url === "node:sqlite") loaded.push(url);
    return nextLoad(url, context);
  },
});
await import("${entry}");
if (loaded.length > 0) {
  console.log(loaded.join(","));
  process.exitCode = 1;
}`;
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const handle = yield* spawner.spawn(
        ChildProcess.make(process.execPath, ["--input-type=module", "--eval", script], {
          env: { [SPOOL_ENV]: "" },
          extendEnv: true,
        }),
      );
      const { exitCode, output } = yield* Effect.all(
        {
          exitCode: handle.exitCode,
          output: handle.stdout.pipe(Stream.decodeText, Stream.mkString),
        },
        { concurrency: "unbounded" },
      );

      expect(exitCode).toBe(SUCCESS);
      expect(output).toBe("");
    }).pipe(Effect.scoped),
  );
});
