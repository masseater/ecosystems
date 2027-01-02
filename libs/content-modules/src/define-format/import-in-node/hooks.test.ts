import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect } from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";

/** @hime5 content-modules.test.import-in-node.fixtures */
const FIXTURES = new URL("./fixtures/", import.meta.url);

/** @hime5 content-modules.test.import-in-node.elsewhere */
const ELSEWHERE = new URL("./elsewhere.test.worklet.ts", import.meta.url);

/** @hime5 content-modules.test.import-in-node.worklet */
const WORKLET = new URL("./hooks.test.worklet.ts", import.meta.url);

const printedWith = Effect.fn(function* printedWith(args: readonly string[]) {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  return yield* spawner.string(
    ChildProcess.make(process.execPath, args, { cwd: FIXTURES.pathname }),
  );
});

const printed = (program: string): ReturnType<typeof printedWith> =>
  printedWith(["--import", WORKLET.href, "--input-type=module", "--eval", program]);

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

  it.effect("an import whose worker ends fails, and the next import gets a new worker", () =>
    Effect.gen(function* leaves() {
      const output = yield* printed(
        `await import("./leave.upper").catch(({ message }) => console.log(message));
         console.log((await import("./greeting.upper")).default.trim());`,
      );

      expect(output).toBe("the format upper failed while reading: Error: left\nHELLO\n");
    }),
  );

  it.effect("a module that registers nothing in the worker fails the import", () =>
    Effect.gen(function* elsewhere() {
      const output = yield* printedWith([ELSEWHERE.pathname]);

      expect(output).toContain("does not register the format upper\n");
    }),
  );
});
