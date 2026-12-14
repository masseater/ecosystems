import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** @hime5 node-repo.test.import-content-hooks.fixtures */
const FIXTURES = new URL("./fixtures/", import.meta.url);

/** @hime5 node-repo.test.import-content-hooks.worklet */
const WORKLET = new URL("./hooks.test.worklet.ts", import.meta.url);

/** @hime5 node-repo.test.import-content-hooks.program */
const PROGRAM = `import text from "./greeting.upper"; console.log(text.trim());`;

layer(nodeServices)("registerContentImport", (it) => {
  it.effect("lets a Node.js script import a format whose loader is asynchronous", () =>
    Effect.gen(function* importsFormat() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const output = yield* spawner.string(
        ChildProcess.make(
          process.execPath,
          ["--import", WORKLET.href, "--input-type=module", "--eval", PROGRAM],
          { cwd: FIXTURES.pathname },
        ),
      );

      expect(output).toBe("HELLO\n");
    }),
  );
});
