import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Duration, Effect, Exit, String as Str, pipe } from "effect";
import { TestClock } from "effect/testing";
import { expect } from "vite-plus/test";

import { run } from "./run.ts";

/** @hime5 node-repo.test.process.run.shown-command */
const SHOWN_COMMAND = 'console.log("shown-out"); console.error("shown-err")';

/** @hime5 node-repo.test.process.run.failing-output-command */
const FAILING_OUTPUT_COMMAND = "console.log('out'); console.error('err'); process.exitCode = 3";

/** @hime5 node-repo.test.process.run.lingering-child */
const LINGERING_CHILD = Arr.join(
  [
    "require('child_process')",
    ".spawn('node', ['-e', 'setTimeout(() => {}, 3000)'], { stdio: 'ignore' })",
    ".unref()",
  ],
  "",
);

/** @hime5 node-repo.test.process.run.killed */
const KILLED = 137;

/** @hime5 node-repo.test.process.run.one-group */
const ONE_GROUP = 1;

/** @hime5 node-repo.test.process.run.lingering-limit */
const LINGERING_LIMIT = Duration.fromInputUnsafe("2 seconds");

type Options = Parameters<typeof run>[2];

const node = (script: string, options?: Options): ReturnType<typeof run> =>
  run("node", ["-e", script], options);

layer(nodeServices)("output of a command", (it) => {
  it.effect("standard output comes back without its last line break or its colors", () =>
    Effect.gen(function* returned() {
      const output = yield* node(
        String.raw`console.log(' \u001b[31mred\u001b[0m '); console.error('err')`,
      );

      expect(output).toBe(" red ");
    }),
  );

  it.effect("a program without arguments runs", () =>
    Effect.gen(function* bare() {
      const output = yield* run("true");

      expect(output).toBe("");
    }),
  );

  it.effect("a command whose output is shown writes it and still returns it", () =>
    Effect.gen(function* shown() {
      const entry = new URL("./run.ts", import.meta.url).href;
      const script = `
        import { ManagedRuntime } from "effect";
        import { layer as nodeServices } from "@effect/platform-node/NodeServices";
        import { run } from "${entry}";
        const runtime = ManagedRuntime.make(nodeServices);
        const output = await runtime.runPromise(
          run(process.execPath, ["-e", '${SHOWN_COMMAND}'], { show: true }),
        );
        console.log("RETURN=" + output);
        await runtime.dispose();
      `;
      const output = yield* run(process.execPath, ["--input-type=module", "--eval", script], {
        cwd: import.meta.dirname,
      });

      expect(output).toBe("shown-out\nRETURN=shown-out");
    }),
  );

  it.effect("a command that reads its input sees it closed, so it never waits", () =>
    Effect.gen(function* closed() {
      const output = yield* node("process.stdin.on('end', () => console.log('closed')).resume()");

      expect(output).toBe("closed");
    }),
  );
});

layer(nodeServices)("failure of a command", (it) => {
  it.effect("carries the exit code, the output and the command", () =>
    Effect.gen(function* failed() {
      const error = yield* Effect.flip(
        node("console.log('out'); console.error('err'); process.exitCode = 3"),
      );

      expect(error).toMatchObject({ _tag: "CommandFailed", code: 3, output: "out" });
      expect(error.message).toContain("failed with exit code 3\nout\nerr");
      expect(error.command).toContain("node -e console.log('out')");
    }),
  );

  it.effect("a program that does not exist fails with 127, as a shell reports it", () =>
    Effect.gen(function* missing() {
      const error = yield* Effect.flip(run("no-such-program-here"));

      expect(error).toMatchObject({ code: 127, command: "no-such-program-here" });
    }),
  );

  it.effect("a program that a signal ended fails with 128 and the signal number", () =>
    Effect.gen(function* signaled() {
      const error = yield* Effect.flip(node("process.kill(process.pid, 'SIGKILL')"));

      expect(error.code).toBe(KILLED);
    }),
  );
});

layer(nodeServices)("the message of a failed command", (it) => {
  it.effect("puts the output in the message when show is left out", () =>
    Effect.gen(function* hidden() {
      const error = yield* Effect.flip(node(FAILING_OUTPUT_COMMAND));

      expect({
        code: error.code,
        output: error.output,
        message: error.message,
      }).toStrictEqual({
        code: 3,
        output: "out",
        message: `node -e ${FAILING_OUTPUT_COMMAND} failed with exit code 3\nout\nerr`,
      });
    }),
  );

  it.effect("leaves the output out of the message when show is true", () =>
    Effect.gen(function* shown() {
      const error = yield* Effect.flip(node(FAILING_OUTPUT_COMMAND, { show: true }));

      expect({
        code: error.code,
        output: error.output,
        message: error.message,
      }).toStrictEqual({
        code: 3,
        output: "out",
        message: `node -e ${FAILING_OUTPUT_COMMAND} failed with exit code 3`,
      });
    }),
  );
});

layer(nodeServices)("setup of a command", (it) => {
  it.effect("env adds to the parent environment, and cwd decides where it runs", () =>
    Effect.gen(function* extended() {
      const output = yield* node(
        "console.log(process.env.ADDED, typeof process.env.PATH, process.cwd())",
        { env: { ADDED: "yes" }, cwd: "/" },
      );

      expect(output).toBe("yes string /");
    }),
  );

  it.effect(
    "a program shares the process group of its caller, so stopping the group stops it",
    () =>
      Effect.gen(function* grouped() {
        const output = yield* run("sh", ["-c", 'ps -o pgid= -p "$$,$PPID"']);
        const groups = pipe(Str.split("\n")(output), Arr.map(Str.trim), Arr.dedupe);

        expect(groups).toHaveLength(ONE_GROUP);
      }),
  );

  it.effect("a command returns without waiting for the processes it left behind", () =>
    Effect.gen(function* attached() {
      const exit = yield* Effect.exit(node(LINGERING_CHILD).pipe(Effect.timeout(LINGERING_LIMIT)));

      expect(Exit.isSuccess(exit)).toBe(true);
    }).pipe(TestClock.withLive),
  );
});

/** @hime5 node-repo.test.process.run.finding */
const FINDING = "a.ts:1 unused variable";

/** @hime5 node-repo.test.process.run.dirty-script */
const DIRTY = `console.log("${FINDING}"); process.exitCode = 1`;

type Answer = Effect.Effect<
  Readonly<{ clean: boolean; report: string }>,
  never,
  Effect.Services<ReturnType<typeof run>>
>;

const answered = (linting: ReturnType<typeof run>): Answer =>
  linting.pipe(
    Effect.as({ clean: true, report: "" }),
    Effect.catchTag("CommandFailed", ({ output }) =>
      Effect.succeed({ clean: false, report: output }),
    ),
  );

/** @hime5 node-repo.test.process.run.lint-solutions */
const LINT_SOLUTIONS = {
  correct: (script: string): Answer => answered(run("node", ["-e", script])),
  oneString: (script: string): Answer => answered(run(`node -e ${script}`)),
};

layer(nodeServices)("skill task: run-commands", (it) => {
  it.effect("the correct solution tells the finding from a clean run", () =>
    Effect.gen(function* correct() {
      const dirty = yield* LINT_SOLUTIONS.correct(DIRTY);
      const clean = yield* LINT_SOLUTIONS.correct("");

      expect(dirty).toStrictEqual({ clean: false, report: FINDING });
      expect(clean).toStrictEqual({ clean: true, report: "" });
    }),
  );

  it.effect("a command line in one string never runs", () =>
    Effect.gen(function* oneString() {
      const { report } = yield* LINT_SOLUTIONS.oneString(DIRTY);

      expect(report).not.toBe(FINDING);
    }),
  );
});
