import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { expect, layer } from "@effect/vitest";
import { Array as Arr, Effect, FileSystem, Schema } from "effect";
import { Rpc, RpcGroup } from "effect/rpc";

import { nameOf } from "./identity.ts";

/** @hime5 local-rpc-server.test.identity.greetings */
const GREETINGS = RpcGroup.make(Rpc.make("Greet", { success: Schema.String }));

const namesIn = (main: URL): readonly ReturnType<typeof nameOf>[] => [
  nameOf(main, GREETINGS),
  nameOf(main, RpcGroup.make(Rpc.make("Greeting", { success: Schema.String }))),
  nameOf(
    main,
    RpcGroup.make(Rpc.make("Greet", { payload: Schema.String, success: Schema.String })),
  ),
  nameOf(main, RpcGroup.make(Rpc.make("Greet", { success: Schema.Int }))),
  nameOf(main, RpcGroup.make(Rpc.make("Greet", { success: Schema.String, stream: true }))),
  nameOf(main, RpcGroup.make(Rpc.make("Greet", { success: Schema.Int, stream: true }))),
  nameOf(main, RpcGroup.make(Rpc.make("Greet", { success: Schema.String, error: Schema.String }))),
];

const programOf = Effect.fn(function* programOf(version: string) {
  const fs = yield* FileSystem.FileSystem;
  const root = yield* fs.makeTempDirectoryScoped();
  const release = (released: string): Effect.Effect<void> =>
    fs.writeFileString(`${root}/package.json`, `{"version":"${released}"}`).pipe(Effect.orDie);
  yield* release(version);
  yield* fs.writeFileString(`${root}/main.ts`, "");
  return { main: new URL(`file://${root}/main.ts`), release };
});

layer(nodeServices)("the name of a server", (it) => {
  it.effect("is its own for every change of the questions it answers", () =>
    Effect.gen(function* questions() {
      const { main } = yield* programOf("1.0.0");
      const names = yield* Effect.all(namesIn(main), { concurrency: 1 });

      expect(Arr.dedupe(names)).toHaveLength(names.length);
    }).pipe(Effect.scoped),
  );

  it.effect("changes with the version of the package and stays the same otherwise", () =>
    Effect.gen(function* versions() {
      const { main, release } = yield* programOf("1.0.0");
      const name = nameOf(main, GREETINGS);
      const [first, again] = [yield* name, yield* name];
      yield* release("1.0.1");
      const released = yield* name;

      expect(again).toBe(first);
      expect(released).not.toBe(first);
    }).pipe(Effect.scoped),
  );
});
