import { configs, rules } from "eslint-plugin-drizzle";

import { plainRules, upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

/** Names of the configs the Drizzle plugin ships. */
export type ConfigName = "all" | "recommended";

/**
 * The Drizzle lint rules wrapped for oxlint.
 * @hime5 oxlint-typed-rules.drizzle.plugin
 */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin(
  "drizzle",
  { configs, rules },
  plainRules,
);

export default plugin;
