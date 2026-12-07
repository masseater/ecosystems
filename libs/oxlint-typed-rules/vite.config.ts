import { library } from "@r_masseater/msch/library";
import { LOCKED } from "@r_masseater/msch/locked-inputs";
import { toJson } from "@r_masseater/node-repo/text";
import type { CheckPackageOptions, CheckResult } from "@r_masseater/vite-plus-adopt/attw";
import { Effect, Function, Option, Array as Arr, Record as Rec, pipe } from "effect";
import { defineConfig } from "vite-plus";

import { upstreamPlugins } from "./upstream/modules.ts";

/** Resolves a path relative to this workspace to an absolute file path. */
const local = (path: string): string => new URL(path, import.meta.url).pathname;

/**
 * Runs Are the Types Wrong on a packed tarball with the copy bundled in vite-plus-adopt, loaded
 * only when the check runs.
 */
const checkWithVpTools = (
  tarball: Uint8Array,
  options: CheckPackageOptions,
): Effect.Effect<CheckResult> =>
  Effect.promise(() => import("@r_masseater/vite-plus-adopt/attw")).pipe(
    Effect.flatMap((attw) =>
      Effect.promise(() => attw.checkPackage(attw.createPackageFromTarballData(tarball), options)),
    ),
  );

/**
 * Stand-in for the attw module that the library pack step calls, routing its checks through
 * vite-plus-adopt instead of a direct dependency.
 * @hime5 oxlint-typed-rules.vite-config.attw-module
 */
const attwModule = {
  createPackageFromTarballData: Function.identity,
  checkPackage: (tarball: Uint8Array, options: CheckPackageOptions): Promise<CheckResult> =>
    Effect.runPromise(checkWithVpTools(tarball, options)),
};

/**
 * Virtual module id that bare imports of typescript resolve to, so bundled upstream rules get the
 * tsrs compatibility layer.
 * @hime5 oxlint-typed-rules.vite-config.virtual-typescript
 */
const VIRTUAL_TYPESCRIPT = "\0typescript-default";

/**
 * Quoted path of the tsrs compatibility module, ready to be placed inside generated import
 * statements.
 * @hime5 oxlint-typed-rules.vite-config.ts-compat
 */
const TS_COMPAT = toJson(local("src/ts-compat.ts"));

/** Joins lines of generated JavaScript into the source of one module. */
const moduleSource = (...lines: readonly string[]): string => Arr.join(lines, "\n");

/**
 * Generated source served for the virtual typescript module, re-exporting the compatibility layer
 * and adding the default export that upstream rules import.
 * @hime5 oxlint-typed-rules.vite-config.typescript-default-module
 */
const TYPESCRIPT_DEFAULT_MODULE = moduleSource(
  `import { ts } from ${TS_COMPAT};`,
  `export * from ${TS_COMPAT};`,
  "export default ts;",
);

/**
 * Upstream packages replaced by local implementations when bundling and testing the typed rules,
 * keyed by package name.
 * @hime5 oxlint-typed-rules.vite-config.shims
 */
const shims: Readonly<Record<string, string>> = {
  "ts-api-utils": local("src/ts-api-utils.ts"),
  "@typescript-eslint/utils": local("src/typescript-eslint-utils.ts"),
  "@typescript-eslint/typescript-estree": local(
    "node_modules/@typescript-eslint/typescript-estree/dist/simple-traverse.js",
  ),
};

/**
 * Resolver aliases that match each shimmed package name exactly and point it at its local
 * replacement, for the test resolver.
 * @hime5 oxlint-typed-rules.vite-config.shim-aliases
 */
const shimAliases = pipe(
  Rec.toEntries(shims),
  Arr.map(([name, replacement]) => ({
    find: new RegExp(`^${name}$`, "u"),
    replacement,
  })),
);

/**
 * Vite plugin that redirects imports of typescript to the virtual module with a default export,
 * used by both the pack build and the tests.
 * @hime5 oxlint-typed-rules.vite-config.typescript-default-plugin
 */
const typescriptDefault = {
  name: "typescript-default-export",
  enforce: "pre",
  resolveId: (id: string): string | undefined =>
    Option.getOrUndefined(Option.liftPredicate(VIRTUAL_TYPESCRIPT, () => id === "typescript")),
  load: (id: string): string | undefined =>
    Option.getOrUndefined(
      Option.liftPredicate(TYPESCRIPT_DEFAULT_MODULE, () => id === VIRTUAL_TYPESCRIPT),
    ),
} as const;

export default defineConfig({
  msch: {
    fallow: {
      dynamicallyLoaded: [
        "src/ts-api-utils.ts",
        "src/ts-compat.ts",
        "src/typescript-eslint-utils.ts",
      ],
      ignoreDependencies: [
        "@tsconfig/strictest",
        "@types/react",
        "@typescript-eslint/parser",
        "@typescript-eslint/typescript-estree",
        "combinate",
        "dedent",
      ],
    },
    publish: { installSize: "0 B" },
    devDependencies: {
      "上流の ESLint プラグインのコードが eslint の型を読む": {
        dependencies: ["eslint"],
      },
    },
  },
  plugins: [...upstreamPlugins, typescriptDefault],
  run: {
    tasks: {
      verify: { command: [], dependsOn: ["size"] },
      build: {
        command: "vp pack",
        cache: { input: [...LOCKED.input, "!.fixtures", "!.fixtures/**"] },
      },
      test: { command: "vp test run", dependsOn: ["build"], cache: LOCKED },
      size: { command: "size-limit", dependsOn: ["build"] },
    },
  },
  pack: await library({
    directory: import.meta.dirname,
    inputOptions: { experimental: { attachDebugInfo: "none" } },
    plugins: [typescriptDefault],
    alias: shims,
    deps: {
      alwaysBundle: [/^(?!effect(?:\/|$)|tsrs\/|@effect\/platform-node(?:\/|$))/u],
      neverBundle: [/^(?:effect(?:\/|$)|tsrs\/|@effect\/platform-node(?:\/|$))/u],
    },
    dts: { generator: "oxc" },
    attw: { module: attwModule, profile: "esm-only", level: "error" },
  }),
  resolve: {
    alias: [
      ...shimAliases,
      { find: "@typescript-eslint/rule-tester", replacement: local("upstream/rule-tester.ts") },
      { find: "@local/testkit", replacement: local("upstream/react-testkit.ts") },
      { find: "./create-rule-tester", replacement: local("upstream/remotion-testkit.ts") },
      {
        find: "../rules/no-async-client-component/no-async-client-component.rule",
        replacement: local("upstream/rules/no-async-client-component.ts"),
      },
      {
        find: "../rules/no-client-code-in-server-component/no-client-code-in-server-component.rule",
        replacement: local("upstream/rules/no-client-code-in-server-component.ts"),
      },
      { find: /^vitest$/u, replacement: "vite-plus/test" },
    ],
  },
  test: {
    isolate: false,
    globals: true,
    testTimeout: 120_000,
    server: {
      deps: {
        inline: [
          /@tanstack\/eslint-plugin-/u,
          "eslint-plugin-drizzle",
          "@remotion/eslint-plugin",
          /@eslint-react\//u,
          /eslint-plugin-react-/u,
        ],
      },
    },
    include: [
      "src/**/*.test.ts",
      "upstream/src/__tests__/*.test.ts",
      "upstream/tanstack-query/src/__tests__/*.test.ts",
      "upstream/tanstack-router/src/__tests__/*.test.ts",
      "upstream/drizzle/tests/*.test.ts",
      "upstream/remotion/src/tests/*.test.ts",
      "upstream/react/plugins/**/*.spec.ts",
    ],
  },
});
