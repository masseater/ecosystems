import { configs, rules } from "eslint-plugin-drizzle";

import { plainRules, upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

/** @hime5 oxlint-typed-rules.drizzle.config-name */
export type ConfigName = "all" | "recommended";

/** @hime5 oxlint-typed-rules.drizzle.plugin */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin(
  "drizzle",
  { configs, rules },
  plainRules,
);

export default plugin;
