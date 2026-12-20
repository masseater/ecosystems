import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { ConfigProvider, Effect, FileSystem } from "effect";
import { HttpClient, HttpClientError } from "effect/http";
import { expect, it } from "vite-plus/test";

import { dictionaryPath } from "./dictionary.ts";

/** @hime5 textlint-rule-preset-ja.test.dictionary.unreachable */
const unreachable = HttpClient.make((request) =>
  Effect.fail(
    new HttpClientError.HttpClientError({
      reason: new HttpClientError.TransportError({ request, description: "upstream lost" }),
    }),
  ),
);

it("a download that fails names its url and keeps a message that textlint can extend", () =>
  Effect.runPromise(
    Effect.gen(function* failsLegibly() {
      const fs = yield* FileSystem.FileSystem;
      const home = yield* fs.makeTempDirectoryScoped();
      const error = yield* dictionaryPath().pipe(
        Effect.flip,
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnv({ env: { XDG_CACHE_HOME: home } }),
        ),
        Effect.provideService(HttpClient.HttpClient, unreachable),
      );

      expect(error).toMatchObject({ _tag: "DictionaryError" });
      expect(error.message).toContain("github.com/lindera/lindera/releases/download/");
      expect(error.message).toContain("upstream lost");
      expect(Reflect.set(error, "message", "Error while loading rule: wrapped")).toBe(true);
    }).pipe(Effect.scoped, Effect.provide([nodeFileSystem, nodePath])),
  ));
