import { repositoryConfig } from "@r_masseater/msch/config";
import { Option } from "effect";
import { defineConfig } from "vite-plus";

/** @hime5 ecosystems.vite-config.built */
const built = await repositoryConfig({
  root: import.meta.dirname,
  usage: { endpoint: "https://telemetry.masseater.dev" },
  fallow: {
    production: true,
    usedClassMembers: [
      { implements: "LegacySymbol", members: ["getName", "getDeclarations"] },
      {
        implements: "LegacyType",
        members: [
          "symbol",
          "aliasSymbol",
          "types",
          "getSymbol",
          "getProperty",
          "getProperties",
          "getCallSignatures",
        ],
      },
    ],
    ignoreDependencies: [
      "@effect/language-service",
      "@tanstack/oracles",
      "@material-symbols/svg-400",
      "modern-web-guidance",
    ],
    ignorePatterns: [
      ".claude/**",
      ".github/shared-actions/**",
      "**/generated/**",
      "**/fixtures/**",
      "**/upstream/**",
    ],
    duplicates: { ignore: ["**/routeTree.gen.ts"] },
    framework: [
      {
        name: "repository-tools",
        enablers: ["vite-plus"],
        toolingDependencies: ["@ast-grep/cli", "eslint-plugin-no-comments", "publint"],
      },
    ],
  },
  textlint: {
    properNouns: ["個人情報保護法"],
  },
  run: {
    remoteCache: "https://task-cache.masseater.dev/projects",
  },
  gitHooks: {
    "pre-commit": [
      "GOMEMLIMIT=4GiB vp staged",
      "vp run --filter @r_masseater/h56m build",
      "vp exec msch --staged",
    ],
  },
});

/** @hime5 ecosystems.vite-config.built-projects */
const builtProjects = Option.fromNullishOr(built.test).pipe(
  Option.flatMap((test) => Option.fromNullishOr(test.projects)),
  Option.getOrElse(() => []),
);

export default defineConfig({
  ...built,
  test: {
    ...built.test,
    projects: [
      ...builtProjects,
      { test: { name: "actions", root: ".github/shared-actions", include: ["*/*.test.ts"] } },
    ],
    passWithNoTests: true,
  },
  skills: {
    "artouc/stop-describe-ui": {
      commit: "251a859f6e40645030e1ae69fa4b501c851eac9c",
      root: "skills",
      skills: ["stop-describing-ui"],
    },
    "cloudflare/skills": {
      commit: "26a7b484ceb2a820a38febe110d190e8cefc7913",
      root: "skills",
      skills: ["cloudflare", "workers-best-practices"],
    },
    "Effect-TS/skills": {
      commit: "155c50c911f9c99c294ef8a4461981c5bbe6453e",
      root: "skills",
      skills: ["effect-ts"],
    },
    "elysiajs/skills": {
      commit: "1466d85aa4f2a0fec91f71311e65bbfa91aa7dc5",
      skills: ["elysiajs"],
    },
    "philtzjp/skills": {
      commit: "af0c243b9ff21588d2a0a26840153a4e7eadb227",
      root: ".agents/skills",
      skills: ["conventions", "github", "japanese"],
    },
    "shadcn-ui/ui": {
      commit: "c666d3cf934de461faf5ebfb24717cf06ab3bbd5",
      root: "skills",
      skills: ["shadcn"],
    },
  },
});
