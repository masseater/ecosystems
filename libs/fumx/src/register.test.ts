import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** @hime5 fumx.test.register.fixtures */
const FIXTURES = new URL("./build-song-module/fixtures/", import.meta.url);

/** @hime5 fumx.test.register.module */
const REGISTER = new URL("./register.ts", import.meta.url).href;

/** @hime5 fumx.test.register.program */
const PROGRAM = `import { song } from "./two-five-one.fumx"; process.stdout.write(String(song.bars.length > 0));`;

layer(nodeServices)("fumx register", (it) => {
  it.effect("lets a Node.js script import a song", () =>
    Effect.gen(function* importsSong() {
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const output = yield* spawner.string(
        ChildProcess.make(
          process.execPath,
          ["--import", REGISTER, "--input-type=module", "--eval", PROGRAM],
          { cwd: FIXTURES.pathname },
        ),
      );

      expect(output).toBe("true");
    }),
  );
});
