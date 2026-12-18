import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Record as Rec,
  pipe,
} from "effect";
import { FetchHttpClient } from "effect/http";
import type { PlatformError } from "effect/PlatformError";
import { afterAll, expect, test } from "vite-plus/test";

import { lintText } from "#/index.ts";
import type { Fu4Config, Fu4Error } from "#/index.ts";
import { flattenConfig } from "#/rule/index.ts";

import { actionlint, recommended, zizmor } from "./presets.ts";

/** @hime5 fu4.test.presets.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.presets.unpinned-workflow */
const UNPINNED =
  "name: ci\non: push\npermissions: {}\njobs:\n  test:\n    name: test\n    runs-on: gpu\n    steps:\n      - uses: actions/checkout@v4\n";

/** @hime5 fu4.test.presets.not-found-status */
const NOT_FOUND_STATUS = 404;

const ruleNames = (config: Fu4Config): readonly string[] => Rec.keys(config.rules ?? {});

const reported = Effect.fn("reported")(function* reported(config: Fu4Config) {
  const fileSystem = yield* FileSystem.FileSystem;
  const root = yield* fileSystem.makeTempDirectory({ prefix: "fu4-presets-" });
  const found = yield* lintText({ root, path: ".github/workflows/ci.yml", text: UNPINNED, config });
  return pipe(
    found,
    Arr.map((each) => each.rule),
    Arr.dedupe,
  );
});

const inServices =
  (body: Effect.Effect<void, Fu4Error | PlatformError, FileSystem.FileSystem>) =>
  (): Promise<void> =>
    services.runPromise(body);

test("turns on only the audits of the chosen zizmor concerns", () => {
  expect(ruleNames(zizmor({ concerns: ["references"] }))).toStrictEqual([
    "zizmor/impostor-commit",
    "zizmor/ref-confusion",
    "zizmor/ref-version-mismatch",
    "zizmor/stale-action-refs",
    "zizmor/known-vulnerable-actions",
  ]);
});

test("turns on every zizmor audit by default", () => {
  expect(ruleNames(zizmor())).toContain("zizmor/unpinned-uses");
  expect(ruleNames(zizmor())).toContain("zizmor/template-injection");
});

test(
  "passes zizmor options to the audits as settings",
  inServices(
    Effect.gen(function* zizmorSettings() {
      const rules = yield* reported(
        zizmor({ online: false, rules: { "unpinned-uses": { disable: true } } }),
      );

      expect(rules).not.toContain("zizmor/unpinned-uses");
    }),
  ),
);

test(
  "passes actionlint options to the rules as settings",
  inServices(
    Effect.gen(function* actionlintSettings() {
      const plain = yield* reported(actionlint());
      const labelled = yield* reported(actionlint({ "self-hosted-runner": { labels: ["gpu"] } }));

      expect(plain).toContain("actionlint/runner-label");
      expect(labelled).not.toContain("actionlint/runner-label");
    }),
  ),
);

test(
  "runs actionlint and zizmor together in the recommended preset offline by default",
  inServices(
    Effect.gen(function* together() {
      const calls: string[] = [];
      const fakeFetch: typeof globalThis.fetch = (input) => {
        calls.push(new Request(input).url);
        return Promise.resolve(new Response("", { status: NOT_FOUND_STATUS }));
      };
      const flattened = flattenConfig(recommended());
      const rules = yield* reported(recommended()).pipe(
        Effect.provideService(FetchHttpClient.Fetch, fakeFetch),
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnv({ env: { GH_TOKEN: "test-token" } }),
        ),
      );

      expect(Rec.get(flattened.settings ?? {}, "zizmor")).toStrictEqual(
        Option.some({ online: false }),
      );
      expect(rules).toContain("actionlint/runner-label");
      expect(rules).toContain("zizmor/unpinned-uses");
      expect(calls).toStrictEqual([]);
    }),
  ),
);

test(
  "forwards actionlint and zizmor options through recommended() including online: true",
  inServices(
    Effect.gen(function* forwardsOptions() {
      const calls: string[] = [];
      const fakeFetch: typeof globalThis.fetch = (input) => {
        calls.push(new Request(input).url);
        return Promise.resolve(new Response("", { status: NOT_FOUND_STATUS }));
      };
      const config = recommended({
        actionlint: { "self-hosted-runner": { labels: ["gpu"] } },
        zizmor: { online: true, rules: { "unpinned-uses": { disable: true } } },
      });
      const flattened = flattenConfig(config);
      const rules = yield* reported(config).pipe(
        Effect.provideService(FetchHttpClient.Fetch, fakeFetch),
        Effect.provideService(
          ConfigProvider.ConfigProvider,
          ConfigProvider.fromEnv({ env: { GH_TOKEN: "test-token" } }),
        ),
      );

      expect(Rec.get(flattened.settings ?? {}, "zizmor")).toStrictEqual(
        Option.some({
          online: true,
          rules: { "unpinned-uses": { disable: true } },
        }),
      );
      expect(rules).not.toContain("actionlint/runner-label");
      expect(rules).not.toContain("zizmor/unpinned-uses");
      expect(Arr.isReadonlyArrayNonEmpty(calls)).toBe(true);
    }),
  ),
);
