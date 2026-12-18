import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { pathspecArgument } from "@r_masseater/lint-host";
import {
  Array as Arr,
  ConfigProvider,
  Effect,
  FileSystem,
  ManagedRuntime,
  Option,
  Record as Rec,
} from "effect";
import { Command } from "effect/cli";
import { FetchHttpClient } from "effect/http";
import { afterAll, expect, test } from "vite-plus/test";

import { lintText } from "#/index.ts";
import type { Fu4Config } from "#/index.ts";
import { recommended } from "#/presets/index.ts";
import { flattenConfig } from "#/rule/index.ts";

import { cliFor, onlineFlag, withOnline } from "./cli.ts";

/** @hime5 fu4.test.cli.services */
const services = ManagedRuntime.make(nodeServices);

afterAll(() => services.dispose());

/** @hime5 fu4.test.cli.not-found-status */
const NOT_FOUND_STATUS = 404;

/** @hime5 fu4.test.cli.workflow */
const WORKFLOW =
  "name: ci\non: push\npermissions: {}\njobs:\n  test:\n    name: test\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v4\n";

const recordingFetch =
  (record: (url: string) => void): typeof globalThis.fetch =>
  (input) => {
    record(new Request(input).url);
    return Promise.resolve(new Response("", { status: NOT_FOUND_STATUS }));
  };

const recordedCallsFor = Effect.fn("recordedCallsFor")(function* recordedCallsFor(
  root: string,
  config: Fu4Config,
) {
  const calls: string[] = [];
  yield* lintText({ root, path: ".github/workflows/ci.yml", text: WORKFLOW, config }).pipe(
    Effect.provideService(
      FetchHttpClient.Fetch,
      recordingFetch((url) => {
        calls.push(url);
      }),
    ),
    Effect.provideService(
      ConfigProvider.ConfigProvider,
      ConfigProvider.fromEnv({ env: { GH_TOKEN: "test-token" } }),
    ),
  );
  return calls;
});

test("withOnline sets settings.zizmor.online to true while preserving sibling settings", () => {
  const flattened = flattenConfig({
    extends: [recommended({ actionlint: { "self-hosted-runner": { labels: ["gpu"] } } })],
    settings: {
      zizmor: {
        online: false,
        persona: "pedantic",
        minSeverity: "medium",
      },
    },
  });

  const overridden = withOnline(flattened);

  expect(overridden.settings).toStrictEqual({
    actionlint: { "self-hosted-runner": { labels: ["gpu"] } },
    zizmor: {
      online: true,
      persona: "pedantic",
      minSeverity: "medium",
    },
  });
  expect(withOnline({}).settings).toStrictEqual({ zizmor: { online: true } });
});

test("cliFor keeps recommended() offline by default and enables online audits with --online", () =>
  Effect.gen(function* togglesOnline() {
    const fileSystem = yield* FileSystem.FileSystem;
    const root = yield* fileSystem.makeTempDirectoryScoped({ prefix: "fu4-cli-online-" });
    const offlineConfig = cliFor(false).section({ fu4: recommended() });
    const onlineConfig = cliFor(true).section({ fu4: recommended() });
    const offlineCalls = yield* recordedCallsFor(root, offlineConfig);
    const onlineCalls = yield* recordedCallsFor(root, onlineConfig);

    expect(Rec.get(offlineConfig.settings ?? {}, "zizmor")).toStrictEqual(
      Option.some({ online: false }),
    );
    expect(Rec.get(onlineConfig.settings ?? {}, "zizmor")).toStrictEqual(
      Option.some({ online: true }),
    );
    expect(offlineCalls).toStrictEqual([]);
    expect(Arr.isReadonlyArrayNonEmpty(onlineCalls)).toBe(true);
  }).pipe(Effect.scoped, services.runPromise));

test("parses --online flag as false by default and true when passed", () =>
  Effect.gen(function* parsesFlag() {
    const seen: { readonly online: boolean; readonly pathspecs: readonly string[] }[] = [];
    const probe = Command.make(
      "fu4",
      { pathspecs: pathspecArgument(), online: onlineFlag },
      (parsed) =>
        Effect.sync(() => {
          seen.push(parsed);
        }),
    );
    const run = Command.runWith(probe, { version: "0.0.0" });

    yield* run([]);
    yield* run(["--online", ".github/workflows/ci.yml"]);

    expect(seen).toStrictEqual([
      { online: false, pathspecs: [] },
      { online: true, pathspecs: [".github/workflows/ci.yml"] },
    ]);
  }).pipe(services.runPromise));
