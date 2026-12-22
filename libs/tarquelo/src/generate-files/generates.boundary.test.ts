import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Effect, FileSystem, Schema } from "effect";
import type { PlatformError, Scope } from "effect";
import { Command } from "effect/cli";

import { rust } from "#/write-rust/index.ts";

import { generates } from "./generates.ts";

/** @hime5 tarquelo.test.generates.point */
const Point = Schema.Struct({ x: Schema.Finite }).annotate({ identifier: "Point" });

/** @hime5 tarquelo.test.generates.outcome */
type Outcome = "failed" | "passed";

/** @hime5 tarquelo.test.generates.command */
type Generated = Readonly<{
  file: string;
  run: (...args: readonly string[]) => Effect.Effect<Outcome, never, Command.Environment>;
}>;

/** @hime5 tarquelo.test.generates.generated-in-temporary-directory */
const temporary: Effect.Effect<
  Generated,
  PlatformError.PlatformError,
  FileSystem.FileSystem | Scope.Scope
> = Effect.gen(function* temporary() {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectoryScoped();
  const file = `${root}/src/protocol.rs`;
  const output = new URL(`file://${file}`);
  const command = generates("codegen", [
    rust({ output, types: { Point }, constants: { ORIGIN: "x" } }),
  ]);
  const runWith = Command.runWith(command, { version: "0.0.0" });
  return {
    file,
    run: (...args) =>
      runWith(args).pipe(Effect.match({ onFailure: () => "failed", onSuccess: () => "passed" })),
  };
});

layer(nodeServices)("a command that generates files", (it) => {
  it.effect("writes the file and then passes the check", () =>
    Effect.gen(function* writes() {
      const fileSystem = yield* FileSystem.FileSystem;
      const { file, run } = yield* temporary;
      const first = yield* run();
      const written = yield* fileSystem.readFileString(file);
      const check = yield* run("--check");

      expect([first, check]).toStrictEqual(["passed", "passed"]);
      expect(written).toContain("// @generated from Effect Schema by codegen. Do not edit.");
      expect(written).toContain("pub struct Point");
    }).pipe(Effect.scoped),
  );

  it.effect("the check fails without a file and writes none", () =>
    Effect.gen(function* missing() {
      const fileSystem = yield* FileSystem.FileSystem;
      const { file, run } = yield* temporary;
      const check = yield* run("--check");
      const isWritten = yield* fileSystem.exists(file);

      expect(check).toBe("failed");
      expect(isWritten).toBe(false);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("the check of a command that generates files", (it) => {
  it.effect("the check fails after an edit, and generating again repairs it", () =>
    Effect.gen(function* edited() {
      const fileSystem = yield* FileSystem.FileSystem;
      const { file, run } = yield* temporary;
      yield* run();
      yield* fileSystem.writeFileString(file, "// edited\n");
      const stale = yield* run("--check");
      yield* run();
      const repaired = yield* run("--check");

      expect([stale, repaired]).toStrictEqual(["failed", "passed"]);
    }).pipe(Effect.scoped),
  );

  it.effect("the check fails when another file declares a generated name", () =>
    Effect.gen(function* copied() {
      const fileSystem = yield* FileSystem.FileSystem;
      const { file, run } = yield* temporary;
      yield* run();
      yield* fileSystem.writeFileString(`${file}.copy.rs`, "pub struct Point;\n");
      const check = yield* run("--check");

      expect(check).toBe("failed");
    }).pipe(Effect.scoped),
  );
});
