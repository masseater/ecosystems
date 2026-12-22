import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** @hime5 lumbrixa.test.import-in-node.fixtures */
const FIXTURES = new URL("./fixtures/", import.meta.url);

/** @hime5 lumbrixa.test.import-in-node.worklet */
const WORKLET = new URL("./hooks.test.worklet.ts", import.meta.url);

const printed = Effect.fn(function* printed(program: string) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const command = ChildProcess.make(
    process.execPath,
    ["--import", WORKLET.href, "--input-type=module", "--eval", program],
    { cwd: FIXTURES.pathname },
  );
  return yield* spawner.string(command);
});

layer(nodeServices)("registerFormat", (it) => {
  it.effect("lets a Node.js script import a format that is read asynchronously", () =>
    Effect.gen(function* importsFormat() {
      const output = yield* printed(
        `import text from "./greeting.upper"; console.log(text.trim());`,
      );

      expect(output).toBe("HELLO\n");
    }),
  );

  it.effect("the import of an unreadable file fails with the place and the message", () =>
    Effect.gen(function* fails() {
      const output = yield* printed(
        `await import("./shout.upper").catch(({ message }) => console.log(message));`,
      );

      expect(output).toContain("shout.upper:2:1 no shouting\n");
    }),
  );
});
