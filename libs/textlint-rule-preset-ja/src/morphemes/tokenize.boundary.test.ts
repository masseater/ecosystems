import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { Effect } from "effect";
import { FetchHttpClient } from "effect/http";
import { expect, it, vi } from "vite-plus/test";

import { dictionaryPath } from "./dictionary.ts";
import { tokenizerFrom } from "./tokenize.ts";

/** @hime5 textlint-rule-preset-ja.test.tokenize.offline */
const OFFLINE = "offline";

/** @hime5 textlint-rule-preset-ja.test.tokenize.loads */
const LOADS = 2;

it("a dictionary that could not be loaded is loaded again, and only until it is there", () =>
  Effect.runPromise(
    Effect.gen(function* recovers() {
      const load = vi.fn<typeof dictionaryPath>(dictionaryPath);
      load.mockReturnValueOnce(Effect.die(OFFLINE));
      const tokenizer = tokenizerFrom(Effect.suspend(load));

      const failure = yield* tokenizer.pipe(Effect.sandbox, Effect.flip);
      const [first, ...later] = yield* Effect.all([tokenizer, tokenizer, tokenizer], {
        concurrency: 2,
      });

      expect(String(failure)).toContain(OFFLINE);
      expect(first.tokenize("人")).toStrictEqual([expect.objectContaining({ pos: "名詞" })]);
      expect(later).toStrictEqual([first, first]);
      expect(load).toHaveBeenCalledTimes(LOADS);
    }).pipe(Effect.provide([nodeFileSystem, nodePath, FetchHttpClient.layer])),
  ));
