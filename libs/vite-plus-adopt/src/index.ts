import { defineTool } from "@r_masseater/vpa";
import { Effect } from "effect";

import manifest from "#package.json" with { type: "json" };

import { checkDependencies } from "./dependency-rules.ts";
import { SettingsSchema } from "./settings.ts";
import { listDependencies } from "./workspace.ts";

/** @hime5 vite-plus-adopt.index.dependency-rules */
const DEPENDENCY_RULES = defineTool({
  key: "dependencyRules",
  manifest,
  module: import.meta.url,
  settings: SettingsSchema,
  check: ({ root, settings }) =>
    listDependencies(root).pipe(
      Effect.map((dependencies) => ({
        dependencies: dependencies.length,
        findings: checkDependencies(settings, dependencies),
      })),
    ),
});

/** @stability experimental */
export const dependencyRules = (): typeof DEPENDENCY_RULES => DEPENDENCY_RULES;
