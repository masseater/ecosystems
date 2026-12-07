import { usageMeter } from "@r_masseater/node-repo/usage-meter";
import tanstackStart from "@tanstack/eslint-plugin-start";
import type { Plugin } from "vite-plus/lint/plugins";

import { typedRules } from "#/typed-rule/index.ts";

/**
 * TanStack Start's ESLint rules adapted to run with type information inside oxlint, with usage
 * metering.
 * @hime5 oxlint-typed-rules.tanstack-start.plugin
 */
const plugin: Plugin & { readonly meta: { readonly name: string } } = {
  meta: { name: "tanstack-start" },
  rules: usageMeter(import.meta.url)
    .within("tanstack-start")
    .rules(typedRules(tanstackStart.rules)),
};

export default plugin;
