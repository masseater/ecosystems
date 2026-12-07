import tanstackRouter from "@tanstack/eslint-plugin-router";

import { plainRules, upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

/** Names of the configs the TanStack Router plugin ships. */
export type ConfigName = "recommended" | "flat/recommended";

/**
 * The TanStack Router lint rules wrapped for oxlint.
 * @hime5 oxlint-typed-rules.tanstack-router.plugin
 */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin(
  "tanstack-router",
  tanstackRouter,
  plainRules,
);

export default plugin;
