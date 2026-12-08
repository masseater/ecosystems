import remotion from "@remotion/eslint-plugin";

import { plainRules, upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

/** Names of the configs the Remotion plugin ships. */
export type ConfigName = "recommended";

/**
 * The Remotion lint rules wrapped for oxlint.
 * @hime5 oxlint-typed-rules.remotion.plugin
 */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin("@remotion", remotion, plainRules);

export default plugin;
