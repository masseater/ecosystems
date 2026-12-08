import { Array as Arr, pipe } from "effect";

import type { Coordinate } from "#/presets/audit-workflows/coordinate-model.ts";
import {
  all,
  any,
  configurable,
  field,
  fixed,
  lessThan,
} from "#/presets/audit-workflows/coordinate.ts";

/** @hime5 fu4.cache-poisoning-coordinates.boolean Input kind of an action option that takes true or false. */
const BOOLEAN = { type: "boolean" } as const;

/** @hime5 fu4.cache-poisoning-coordinates.free-string Input kind of an action option that takes any text. */
const FREE = { type: "free-string" } as const;

/** @hime5 fu4.cache-poisoning-coordinates.node-cache When actions/setup-node restores a cache: a package manager named in cache, or its package manager cache left on. */
const NODE_CACHE = any(
  field("opt-in")("cache")({ type: "exact", items: ["npm", "yarn", "pnpm"] })(false),
  field("opt-in")("package-manager-cache")(BOOLEAN)(true),
);

/** @hime5 fu4.cache-poisoning-coordinates.uv-legacy Caching that setup-uv before v10 turns on by default. */
const UV_LEGACY = all(lessThan("v10"), field("opt-in")("enable-cache")(BOOLEAN)(true));

/** @hime5 fu4.cache-poisoning-coordinates.uv-cache When setup-uv restores a cache, either asked for or on by default in old versions. */
const UV_CACHE = any(
  field("opt-in")("enable-cache")({ type: "exact", items: ["true"] })(false),
  UV_LEGACY,
);

/** @hime5 fu4.cache-poisoning-coordinates.buildx-cache When setup-buildx caches its binary, which it does unless turned off or pinned to a version. */
const BUILDX_CACHE = all(
  field("opt-in")("cache-binary")(BOOLEAN)(true),
  field("opt-in")("version")(FREE)(false),
);

/** @hime5 fu4.cache-poisoning-coordinates.composer-cache When the Composer install action caches, which it does unless told to ignore the cache. */
const COMPOSER_CACHE = field("opt-out")("ignore-cache")({
  type: "exact",
  items: ["yes", "true", "1"],
})(true);

/** @hime5 fu4.cache-poisoning-coordinates.cache-aware Actions that may restore a cache an attacker could have poisoned, with the inputs that turn caching on. */
export const CACHE_AWARE: readonly Coordinate[] = [
  configurable("actions/cache")(field("opt-out")("lookup-only")(BOOLEAN)(true)),
  configurable("actions/setup-java")(field("opt-in")("cache")(FREE)(false)),
  configurable("actions/setup-go")(field("opt-in")("cache")(BOOLEAN)(true)),
  configurable("actions/setup-node")(NODE_CACHE),
  configurable("actions/setup-python")(field("opt-in")("cache")(FREE)(false)),
  configurable("actions/setup-dotnet")(field("opt-in")("cache")(BOOLEAN)(false)),
  configurable("astral-sh/setup-uv")(UV_CACHE),
  configurable("Swatinem/rust-cache")(field("opt-out")("lookup-only")(BOOLEAN)(true)),
  configurable("ruby/setup-ruby")(field("opt-in")("bundler-cache")(BOOLEAN)(false)),
  configurable("PyO3/maturin-action")(field("opt-in")("sccache")(BOOLEAN)(false)),
  configurable("mlugg/setup-zig")(field("opt-in")("use-cache")(BOOLEAN)(true)),
  configurable("oven-sh/setup-bun")(field("opt-out")("no-cache")(BOOLEAN)(true)),
  configurable("pnpm/setup")(field("opt-in")("cache")(BOOLEAN)(false)),
  configurable("DeterminateSystems/magic-nix-cache-action")(
    field("opt-in")("use-gha-cache")(BOOLEAN)(true),
  ),
  configurable("graalvm/setup-graalvm")(field("opt-in")("cache")(FREE)(false)),
  configurable("gradle/actions/setup-gradle")(field("opt-out")("cache-disabled")(BOOLEAN)(true)),
  configurable("docker/setup-buildx-action")(BUILDX_CACHE),
  configurable("actions-rust-lang/setup-rust-toolchain")(field("opt-in")("cache")(BOOLEAN)(true)),
  fixed("Mozilla-Actions/sccache-action"),
  fixed("nix-community/cache-nix-action"),
  configurable("jdx/mise-action")(field("opt-in")("cache")(BOOLEAN)(true)),
  configurable("ramsey/composer-install")(COMPOSER_CACHE),
  fixed("awalsh128/cache-apt-pkgs-action"),
];

/** @hime5 fu4.cache-poisoning-coordinates.releasers Actions that always publish a release or package. */
const RELEASERS = [
  "pypa/gh-action-pypi-publish",
  "rubygems/release-gem",
  "jreleaser/release-action",
  "goreleaser/goreleaser-action",
  "softprops/action-gh-release",
  "release-drafter/release-drafter",
  "googleapis/release-please-action",
];

/** @hime5 fu4.cache-poisoning-coordinates.deployers Actions that always push an image or deploy to a cloud. */
const DEPLOYERS = [
  "redhat-actions/push-to-registry",
  "aws-actions/amazon-ecs-deploy-task-definition",
  "aws-actions/aws-cloudformation-github-deploy",
  "Azure/aci-deploy",
  "Azure/container-apps-deploy-action",
  "Azure/functions-action",
  "Azure/sql-action",
  "cloudflare/wrangler-action",
  "google-github-actions/deploy-appengine",
  "google-github-actions/deploy-cloudrun",
  "google-github-actions/deploy-cloud-functions",
];

const fixedAll = (uses: readonly string[]): readonly Coordinate[] => pipe(uses, Arr.map(fixed));

/** @hime5 fu4.cache-poisoning-coordinates.publishers Actions whose output a poisoned cache could reach users through, so a cache restored before them is a risk. */
export const PUBLISHERS: readonly Coordinate[] = [
  ...fixedAll(RELEASERS),
  configurable("docker/build-push-action")(field("opt-in")("push")(BOOLEAN)(true)),
  ...fixedAll(DEPLOYERS),
];
