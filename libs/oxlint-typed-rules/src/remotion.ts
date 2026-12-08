import remotion from "@remotion/eslint-plugin";

import { plainRules, upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

/** @hime5 oxlint-typed-rules.remotion.config-name */
export type ConfigName = "recommended";

/** @hime5 oxlint-typed-rules.remotion.plugin */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin("@remotion", remotion, plainRules);

export default plugin;
