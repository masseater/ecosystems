import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  Effect,
  FileSystem,
  ManagedRuntime,
  Path,
  Record as Rec,
  pipe,
} from "effect";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { afterAll, expect, test } from "vite-plus/test";

import { usageMeter } from "./usage-meter.ts";
import { talliesIn } from "./usage-report.ts";
import { SPOOL_ENV } from "./usage-tally.ts";

/**
 * Runtime with the Node file system, path and process spawner that runs each spool test, disposed
 * after the file.
 * @hime5 node-repo.test.usage-meter.services
 */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/**
 * URL of the meter module that the spawned test programs import, so they load the same source as
 * the test.
 * @hime5 node-repo.test.usage-meter.meter-url
 */
const METER = new URL("./usage-meter.ts", import.meta.url).href;

/**
 * Number of spool files a metered process is expected to leave, one per process.
 * @hime5 node-repo.test.usage-meter.one-file
 */
const ONE_FILE = 1;

/**
 * Exit code a spawned test program must end with for its spool to be read.
 * @hime5 node-repo.test.usage-meter.success
 */
const SUCCESS = 0;

/**
 * Program that wraps rules, functions and nested plugins and calls some of them, checking that each
 * exported name gets its own call counter, zero for unused ones.
 * @hime5 node-repo.test.usage-meter.counting-program
 */
const COUNTING = `
import { usageMeter } from "${METER}";
const meter = usageMeter(import.meta.url);
const rules = meter.rules({
  oxlint: { meta: {}, create: (context) => context },
  textlint: (context) => context,
  unused: { meta: {}, create: () => ({}) },
});
const functions = meter.functions({ add: (a, b) => a + b, constant: 1 });
const plugins = meter.within("engine").plugins({ style: { rules: { rule: { check: () => {} } } } });
plugins.style.rules.rule.check();
rules.oxlint.create(1);
rules.oxlint.create(2);
rules.textlint(3);
functions.add(1, 2);
`;

/**
 * Program that fails unless a wrapped rule keeps its meta object and passes through what its create
 * function returns.
 * @hime5 node-repo.test.usage-meter.keeping-program
 */
const KEEPING = `
import { usageMeter } from "${METER}";
const meta = { type: "problem" };
const rules = usageMeter(import.meta.url).rules({ rule: { meta, create: (context) => ({ context }) } });
if (rules.rule.meta !== meta || rules.rule.create(7).context !== 7) process.exitCode = 1;
`;

/**
 * Runs a program in a child Node process with a fresh spool directory, asserts that it exits
 * cleanly and hands the spool files' contents to a check.
 */
const checked = (program: string, check: (texts: readonly string[]) => void): Promise<void> =>
  services.runPromise(
    Effect.gen(function* runWithSpool() {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const spool = yield* fs.makeTempDirectory({ prefix: "usage-meter-" });
      const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
      const code = yield* spawner.exitCode(
        ChildProcess.make(process.execPath, ["--input-type=module", "--eval", program], {
          cwd: import.meta.dirname,
          env: { [SPOOL_ENV]: spool },
          extendEnv: true,
        }),
      );

      expect(code).toBe(SUCCESS);

      const files = yield* fs.readDirectory(spool);
      const texts = yield* Effect.forEach(
        files,
        (file) => fs.readFileString(path.join(spool, file)),
        { concurrency: "unbounded" },
      );
      check(texts);
    }).pipe(Effect.scoped),
  );

test("without a spool the meter returns the same objects", () => {
  const rules = { rule: { create: (): object => ({}) } };

  expect(usageMeter(import.meta.url).rules(rules)).toBe(rules);
});

test("a process with a spool writes one file with a counter per exported name", () =>
  checked(COUNTING, (texts) => {
    expect(texts).toHaveLength(ONE_FILE);

    const counts = pipe(
      texts,
      Arr.flatMap(talliesIn),
      Arr.map(({ kind, name, calls }) => [`${kind}:${name}`, calls] as const),
      Rec.fromEntries,
    );

    expect(counts).toStrictEqual({
      "rule:oxlint": 2,
      "rule:textlint": 1,
      "rule:unused": 0,
      "function:add": 1,
      "function:constant": 0,
      "rule:engine/style/rule": 1,
    });
  }));

test("wrapped rules keep their meta and return what the rule returns", () =>
  checked(KEEPING, (texts) => {
    expect(texts).toHaveLength(ONE_FILE);
  }));
