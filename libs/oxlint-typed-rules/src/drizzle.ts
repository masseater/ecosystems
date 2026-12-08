import { configs, rules } from "eslint-plugin-drizzle";

import { plainRules, upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

export type ConfigName = "all" | "recommended";

/** @hime5 oxlint-typed-rules.drizzle.plugin The Drizzle lint rules wrapped for oxlint. */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin(
  "drizzle",
  { configs, rules },
  plainRules,
);

export default plugin;
