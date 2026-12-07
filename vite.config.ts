import { repositoryConfig } from "@r_masseater/msch/config";
import { Option } from "effect";
import { defineConfig } from "vite-plus";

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
    ignoreDependencies: ["@effect/language-service"],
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
      commit: "47dfc2ce969bf62acf8bc231198ade4bb02712e0",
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
    "nanaism/yomiyasu": {
      commit: "3979c750b5e1fe9892bd47bb354f0fb51d534ff2",
      root: "skills",
      skills: ["yomiyasu"],
    },
    "philtzjp/skills": {
      commit: "996c255918e69d657641e17bfc08a1262e66ba88",
      root: ".agents/skills",
      skills: ["conventions", "github", "japanese"],
    },
    "shadcn-ui/ui": {
      commit: "28ec0d7ad085fac9a03605318684cc8faa29917b",
      root: "skills",
      skills: ["shadcn"],
    },
  },
});
