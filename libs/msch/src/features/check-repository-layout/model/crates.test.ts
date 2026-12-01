import { layer as nodeServicesLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { Array as Arr, Effect, Layer, String as Str, pipe } from "effect";
import { expect } from "vite-plus/test";

import { RepositoryFiles } from "#/shared/lib/repository-files.ts";
import { fixtureLayer, gitRepositoryWith } from "#/shared/lib/repository.test.support.ts";

import { checkCrates } from "./crates.ts";

const survivesMissingMember = Effect.gen(function* survivesMissingMember() {
  const root = yield* gitRepositoryWith({
    "Cargo.toml": '[workspace]\nmembers = ["crates/gone"]\n',
    "package.json": "{}",
    "pnpm-workspace.yaml": "packages:\n  - crates/*\n",
  });
  const problems = yield* checkCrates(root);
  expect(problems).toStrictEqual([]);
});

const VERIFIED = 'export default { run: { tasks: { verify: "cargo test" } } };\n';

const crate = (directory: string, name: string, version: string): Record<string, string> => ({
  [`${directory}/Cargo.toml`]: `[package]\nname = "${name}"\nversion = "${version}"\nedition = "2024"\n`,
  [`${directory}/src/lib.rs`]: "",
});

const workspace = (directory: string, version: string, config: string): Record<string, string> => ({
  [`${directory}/package.json`]: `{ "name": "${directory}", "version": "${version}" }\n`,
  [`${directory}/vite.config.ts`]: config,
});

const findingsFor = Effect.fn("findingsFor")(function* findingsFor(
  members: readonly string[],
  files: Readonly<Record<string, string>>,
) {
  const repositoryFiles = yield* RepositoryFiles;
  const root = yield* gitRepositoryWith({
    "Cargo.toml": `[workspace]\nresolver = "3"\nmembers = [${pipe(
      members,
      Arr.map((member) => `"${member}"`),
      Arr.join(", "),
    )}]\n`,
    "package.json": "{}",
    "pnpm-workspace.yaml": "packages:\n  - libs/*\n",
    ...files,
  });
  const problems = yield* checkCrates(root);
  return pipe(
    problems,
    Arr.map(({ file, rule }) => `${repositoryFiles.relative(root, file)} ${rule}`),
    (found) => Arr.sort(found, Str.Order),
  );
});

const flagsUncheckedAndDriftingCrates = Effect.gen(function* flagsUncheckedAndDriftingCrates() {
  const found = yield* findingsFor(["libs/plain", "libs/drift", "tools/loose"], {
    ...workspace("libs/plain", "1.0.0", "export default {};\n"),
    ...crate("libs/plain", "plain", "1.0.0"),
    ...workspace("libs/drift", "2.0.0", VERIFIED),
    ...crate("libs/drift", "drift", "1.0.0"),
    ...crate("tools/loose", "loose", "1.0.0"),
  });
  expect(found).toStrictEqual([
    "libs/drift/Cargo.toml release-version",
    "libs/plain/Cargo.toml unverified-crate",
    "tools/loose/Cargo.toml unverified-crate",
  ]);
});

const passesVerifiedCratesInStep = Effect.gen(function* passesVerifiedCratesInStep() {
  const found = yield* findingsFor(["libs/kit"], {
    ...workspace("libs/kit", "1.0.0", VERIFIED),
    ...crate("libs/kit", "kit", "1.0.0"),
  });
  expect(found).toStrictEqual([]);
});

layer(Layer.mergeAll(nodeServicesLayer, fixtureLayer))("crates", (it) => {
  it.effect(
    "reports nothing instead of failing when cargo cannot read the workspace",
    () => survivesMissingMember,
  );
  it.effect(
    "flags a crate that verify never checks and one whose version drifts from its package.json",
    () => flagsUncheckedAndDriftingCrates,
  );
  it.effect(
    "passes a crate in a workspace that verifies it at the version of its package.json",
    () => passesVerifiedCratesInStep,
  );
});
