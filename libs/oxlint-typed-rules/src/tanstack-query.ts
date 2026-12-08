import tanstackQuery from "@tanstack/eslint-plugin-query";

import { optionallyTypedRules } from "#/typed-rule/index.ts";
import { upstreamPlugin } from "#/upstream-plugin/index.ts";
import type { UpstreamPlugin } from "#/upstream-plugin/index.ts";

export type ConfigName =
  | "recommended"
  | "recommendedStrict"
  | "flat/recommended"
  | "flat/recommended-strict";

/** @hime5 oxlint-typed-rules.tanstack-query.plugin The TanStack Query lint rules wrapped for oxlint, using type information when available. */
const plugin: UpstreamPlugin<ConfigName> = upstreamPlugin(
  "tanstack-query",
  tanstackQuery,
  optionallyTypedRules,
);

export default plugin;
