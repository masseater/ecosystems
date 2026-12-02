import { usageMeter } from "@r_masseater/masseater-utils/usage-meter";
import tanstackStart from "@tanstack/eslint-plugin-start";
import type { Plugin } from "vite-plus/lint/plugins";

import { typedRules } from "#/entities/typed-rule/index.ts";

const plugin: Plugin & { readonly meta: { readonly name: string } } = {
  meta: { name: "tanstack-start" },
  rules: usageMeter(import.meta.url)
    .within("tanstack-start")
    .rules(typedRules(tanstackStart.rules)),
};

export default plugin;
