import { Array as Arr, Option, Predicate, Schema, String as Str, pipe } from "effect";

import { CORPUS, FAMILY, caseOf } from "#/bench/index.ts";
import type { Case, Context, Tool } from "#/bench/index.ts";
import { containing, fromJson, indexKeys, linesOf, orNone } from "#/findings.ts";

/**
 * Shell expansion listing every app source directory the structure linters scan.
 * @hime5 lint-bench.structure.sources
 */
const SOURCES = "$(ls -d apps/*/src)";

/**
 * Vertical-slice layer names from top to bottom, embedded into each generated tool config.
 * @hime5 lint-bench.structure.layers
 */
const LAYERS = '["app", "features", "shared"]';

/**
 * Scope label shared by the tools that check vertical-slice layer imports in app sources.
 * @hime5 lint-bench.structure.slice-scope
 */
const SLICE_SCOPE = "Vertical slice layer imports in apps/*/src";

/** Path of an executable installed in the benchmark's npm directory. */
const npmBin = (context: Context, name: string): string => `${context.npm}/.bin/${name}`;

/** Summary block of a dependency-cruiser report, holding its violations. */
const CruiseSummary = Schema.Struct({ violations: Schema.Array(Schema.Unknown) });

/** JSON report of dependency-cruiser as far as the benchmark reads it. */
const Cruise = Schema.Struct({ summary: CruiseSummary });

/** One file entry of an ESLint JSON report with its messages. */
const EslintFile = Schema.Struct({ messages: Schema.Array(Schema.Unknown) });

/** ESLint JSON report as a list of file entries. */
const EslintReport = Schema.Array(EslintFile);

/** Turns a dependency-cruiser report into one finding key per violation. */
const cruiseKeys = fromJson(Schema.decodeUnknownOption(Cruise))((cruise) =>
  indexKeys(cruise.summary.violations),
);

/** Turns an ESLint report into one finding key per message across all files. */
const eslintKeys = fromJson(Schema.decodeUnknownOption(EslintReport))((files) =>
  indexKeys(
    pipe(
      files,
      Arr.flatMap((file) => file.messages),
    ),
  ),
);

/**
 * dependency-cruiser config that forbids imports from a lower layer to a higher one and across
 * feature slices.
 * @hime5 lint-bench.structure.depcruise-config
 */
const depcruiseConfig = `const ws = "^apps/[^/]+/src/";
const layers = ${LAYERS};
module.exports = {
  forbidden: [
    ...layers.slice(1).map((layer, index) => ({
      name: "slice-" + layer,
      severity: "error",
      from: { path: "(" + ws + ")" + layer + "/" },
      to: { path: "^$1(" + layers.join("|") + ")/", pathNot: "^$1(" + layers.slice(index + 1).join("|") + ")/" },
    })),
    { name: "slice-cross-slice", severity: "error", from: { path: "(" + ws + ")(features)/([^/]+)/" }, to: { path: "^$1$2/", pathNot: "^$1$2/$3/" } },
  ],
  options: {
    doNotFollow: { path: "node_modules" },
    exclude: { path: "(node_modules|/dist/|\\\\.test\\\\.)" },
    tsPreCompilationDeps: true,
    enhancedResolveOptions: { exportsFields: ["exports"], conditionNames: ["import", "node", "default", "types"], extensions: [".ts", ".tsx", ".js", ".mjs", ".d.ts"] },
  },
};
`;

/**
 * ESLint flat config that enforces the slice layers with eslint-plugin-boundaries, loading the
 * plugin from the benchmark's npm directory.
 */
const eslintConfig = (
  npm: string,
): string => `import boundaries from "${npm}/eslint-plugin-boundaries/dist/index.js";
import parser from "${npm}/@typescript-eslint/parser/dist/index.js";
const layers = ${LAYERS};
export default [
  { ignores: ["**/node_modules/**", "**/dist/**", "**/*.gen.ts", "**/*.test.ts"] },
  {
    files: ["apps/*/src/**/*.{ts,tsx}"],
    languageOptions: { parser },
    plugins: { boundaries },
    settings: {
      "boundaries/elements": layers.map((type) => ({ type, pattern: "apps/*/src/" + type, capture: ["group", "ws"] })),
      "import/resolver": { typescript: { project: ["apps/*/tsconfig.json"], noWarnOnMultipleProjects: true } },
    },
    rules: {
      "boundaries/dependencies": [2, {
        default: "allow",
        policies: layers.map((type, index) => ({
          from: { element: { type } },
          disallow: { to: { element: { types: layers.slice(0, index), captured: { group: "{{ from.element.captured.group }}", ws: "{{ from.element.captured.ws }}" } } } },
        })),
      }],
    },
  },
];
`;

/**
 * Sheriff config that tags each app source layer and lets a layer depend only on itself and the
 * layers below.
 * @hime5 lint-bench.structure.sheriff-config
 */
const sheriffConfig = `import { execSync } from "node:child_process";
const files = execSync("git ls-files 'apps/*/src/app/*.ts' 'apps/*/src/app/*.tsx'", { encoding: "utf8" })
  .split("\\n")
  .filter((file) => file !== "" && !/\\.test\\.|\\.d\\.ts$|\\.gen\\./u.test(file)
});
const layers = ${LAYERS};
export const config = {
  entryPoints: Object.fromEntries(files.map((file) => [file, file])),
  enableBarrelLess: true,
  modules: { "<group>/<ws>/src/<layer>": ["layer:<layer>"] },
  depRules: {
    root: "*",
    noTag: "*",
    ...Object.fromEntries(layers.map((layer, index) => ["layer:" + layer, [...layers.slice(index).map((lower) => "layer:" + lower), "noTag"]])),
  },
};
`;

/**
 * ls-lint config enforcing kebab-case and snake_case file and directory names in source trees.
 * @hime5 lint-bench.structure.ls-lint-config
 */
const lsLintConfig = `ls:
  "{apps,libs,tools}/*/src":
    .dir: kebab-case | snake_case
    .ts: kebab-case
    .tsx: kebab-case | PascalCase
    .rs: snake_case
ignore:
  - .git
  - node_modules
  - target
  - "{apps,libs,tools}/*/node_modules"
  - "{apps,libs,tools}/*/target"
`;

/**
 * Config files the benchmark writes before running the structure tools, keyed by file name.
 * @hime5 lint-bench.structure.structure-config
 */
export const structureConfig = {
  "depcruise.cjs": depcruiseConfig,
};

/**
 * Matches an indented line of Sheriff output, which is how it lists each violation.
 * @hime5 lint-bench.structure.indented
 */
const INDENTED = /^\s{2,}\S/u;

/** Tells whether Sheriff output lacks its success message. */
const failed = Predicate.not(Str.includes("All projects validated successfully"));

/** Extracts the violation lines from Sheriff output when the verification failed. */
const sheriffFindings = (text: string): readonly string[] =>
  orNone(
    pipe(
      Option.liftPredicate(text, failed),
      Option.map((output) => Arr.filter(linesOf(output), (line) => INDENTED.test(line))),
    ),
  );

/**
 * Structure linters compared in the benchmark, wism against dependency-cruiser,
 * eslint-plugin-boundaries, Sheriff and ls-lint, with how to run each and read its findings.
 * @hime5 lint-bench.structure.tools
 */
const TOOLS: readonly Tool[] = [
  {
    tool: "wism",
    version: "workspace",
    own: true,
    scope:
      "The repository's own config: placement, vertical slices, module trees and imports of TS, Rust and Markdown",
    repositoryRoot: true,
    command: (context) => `node ${context.bins["wism"] ?? ""}`,
    findings: containing(":"),
  },
  {
    tool: "dependency-cruiser",
    version: "18.8.0",
    own: false,
    scope: SLICE_SCOPE,
    repositoryRoot: true,
    command: (context) =>
      `${npmBin(context, "depcruise")} --config ${context.config["depcruise.cjs"] ?? ""} -T json ${SOURCES}`,
    findings: cruiseKeys,
  },
  {
    tool: "eslint-plugin-boundaries",
    version: "7.4.4 on ESLint 10.15.0",
    own: false,
    scope: SLICE_SCOPE,
    repositoryRoot: true,
    files: (context) => ({ "eslint.lint-bench.mjs": eslintConfig(context.npm) }),
    command: (context) =>
      `${npmBin(context, "eslint")} --no-config-lookup -c eslint.lint-bench.mjs -f json --report-unused-disable-directives-severity off 'apps/*/src/**/*.{ts,tsx}'`,
    findings: eslintKeys,
  },
  {
    tool: "Sheriff",
    version: "0.20.0",
    own: false,
    scope: `${SLICE_SCOPE}, from every file in src/app`,
    repositoryRoot: true,
    files: () => ({ "sheriff.config.ts": sheriffConfig }),
    command: (context) => `${npmBin(context, "sheriff")} verify`,
    findings: sheriffFindings,
  },
  {
    tool: "ls-lint",
    version: "2.3.2",
    own: false,
    scope: "File and directory names in apps/*/src, libs/*/src and tools/*/src",
    repositoryRoot: true,
    files: () => ({ ".ls-lint.yml": lsLintConfig }),
    command: (context) => npmBin(context, "ls-lint"),
    findings: containing("failed for"),
  },
];

/**
 * Benchmark cases of the structure family, each tool run on the masseater.dev corpus.
 * @hime5 lint-bench.structure.cases
 */
export const structureCases: readonly Case[] = pipe(
  TOOLS,
  Arr.map(caseOf({ family: FAMILY.structure, corpus: CORPUS["masseater.dev"] })),
);
