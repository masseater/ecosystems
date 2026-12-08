import { groupOf, toJson } from "@r_masseater/node-repo/text";
import { Array as Arr, Option, Record, String as Str } from "effect";

import { file, upstreamModules, virtual } from "./rule-modules.ts";

const local = (path: string): string => new URL(path, import.meta.url).pathname;

const moduleSource = (...lines: readonly string[]): string => Arr.join(lines, "\n");

const pluginImport = (path: string): string =>
  `import plugin from ${toJson(local(`../${path}`))};`;

const groupIn = (pattern: Readonly<RegExp>, name: string, text: string): Option.Option<string> =>
  groupOf(name)(pattern.exec(text));

const pairOf = (payload: string): readonly [string, string] => {
  const [plugin = "", rule = ""] = Str.split(payload, "/");
  return [plugin, rule];
};

/** @hime5 oxlint-typed-rules.upstream-modules.react-spec Matches an upstream React rule test file and names the rule it tests. */
const REACT_SPEC =
  /\/upstream\/react\/plugins\/eslint-plugin-react-(?<plugin>[a-z-]+)\/src\/rules\/(?<rule>[^/]+)\/[^/]+\.spec\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.react The upstream React rule tests and the modules they import, mapped onto the ported rules. */
const react = upstreamModules({
  name: "react",
  resolve: (id, importer) =>
    Option.all({
      plugin: groupIn(REACT_SPEC, "plugin", importer),
      rule: groupIn(REACT_SPEC, "rule", importer),
    }).pipe(
      Option.filter(({ rule }) => id === `./${rule}`),
      Option.map(({ plugin, rule }) => virtual(`${plugin}/${rule}`)),
    ),
  load: (payload) => {
    const [plugin, rule] = pairOf(payload);
    return moduleSource(
      pluginImport("src/react.ts"),
      `export const RULE_NAME = ${toJson(rule)};`,
      `export default plugin.rules[${toJson(`${plugin}-${rule}`)}];`,
    );
  },
});

/** @hime5 oxlint-typed-rules.upstream-modules.tanstack-test Matches an upstream TanStack Query or Router rule test file and names its plugin. */
const TANSTACK_TEST = /\/upstream\/tanstack-(?<plugin>query|router)\/src\/__tests__\/[^/]+\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.tanstack-rule Matches the import of a TanStack rule from its test and names the rule. */
const TANSTACK_RULE = /^\.\.\/rules\/(?<rule>[^/]+)\/\k<rule>\.rule$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.parser The module name upstream tests import their parser from. */
const PARSER = "parser";

const tanstackSource = (plugin: string, path: string): string =>
  local(`../node_modules/@tanstack/eslint-plugin-${plugin}/src/${path}.ts`);

const tanstackModuleOf = (plugin: string, id: string) =>
  Option.liftPredicate(id, (candidate) => Str.startsWith("../")(candidate)).pipe(
    Option.map((inside) =>
      groupIn(TANSTACK_RULE, "rule", inside).pipe(
        Option.match({
          onSome: (rule) => virtual(`${plugin}/${rule}`),
          onNone: () => file(tanstackSource(plugin, Str.slice(3)(inside))),
        }),
      ),
    ),
    Option.orElse(() =>
      Option.liftPredicate(virtual(PARSER), () => id === "@typescript-eslint/parser"),
    ),
  );

/** @hime5 oxlint-typed-rules.upstream-modules.tanstack The upstream TanStack rule tests and the modules they import, mapped onto the ported rules. */
const tanstack = upstreamModules({
  name: "tanstack",
  resolve: (id, importer) =>
    groupIn(TANSTACK_TEST, "plugin", importer).pipe(
      Option.flatMap((plugin) => tanstackModuleOf(plugin, id)),
    ),
  load: (payload) => {
    if (payload === PARSER) return 'export const meta = { name: "oxc" };';
    const [plugin, rule] = pairOf(payload);
    return moduleSource(
      pluginImport(`src/tanstack-${plugin}.ts`),
      `export * from ${toJson(tanstackSource(plugin, `rules/${rule}/${rule}.rule`))};`,
      `export const name = ${toJson(rule)};`,
      `export const rule = plugin.rules[${toJson(rule)}];`,
    );
  },
});

const pluginRule = (path: string) => (rule: string) =>
  moduleSource(pluginImport(path), `export default plugin.rules[${toJson(rule)}];`);

/** @hime5 oxlint-typed-rules.upstream-modules.drizzle-test Matches an upstream Drizzle rule test file. */
const DRIZZLE_TEST = /\/upstream\/drizzle\/tests\/[^/]+\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.drizzle-rule Matches the import of a Drizzle rule from its test and names the rule. */
const DRIZZLE_RULE = /^\.\.\/src\/(?<rule>[a-z-]+)$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.drizzle The upstream Drizzle rule tests and the modules they import, mapped onto the ported rules. */
const drizzle = upstreamModules({
  name: "drizzle",
  resolve: (id, importer) =>
    Option.liftPredicate(importer, (candidate) => DRIZZLE_TEST.test(candidate)).pipe(
      Option.flatMap(() => groupIn(DRIZZLE_RULE, "rule", id)),
      Option.map(virtual),
    ),
  load: pluginRule("src/drizzle.ts"),
});

/** @hime5 oxlint-typed-rules.upstream-modules.remotion-test Matches an upstream Remotion rule test file. */
const REMOTION_TEST = /\/upstream\/remotion\/src\/tests\/[^/]+\.test\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.remotion-rule Matches the import of a Remotion rule from its test and names the file. */
const REMOTION_RULE = /^\.\.\/rules\/(?<file>[a-z0-9-]+)$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.remotion-rule-ids Remotion rule ids keyed by the file that defines each rule upstream. */
const REMOTION_RULE_IDS: Readonly<Record<string, string>> = {
  "no-duration-frames-infinity": "duration-in-frames",
  "no-from-0": "from-0",
  "v4-import": "v4-config-import",
};

/** @hime5 oxlint-typed-rules.upstream-modules.remotion The upstream Remotion rule tests and the modules they import, mapped onto the ported rules. */
const remotion = upstreamModules({
  name: "remotion",
  resolve: (id, importer) =>
    Option.liftPredicate(importer, (candidate) => REMOTION_TEST.test(candidate)).pipe(
      Option.flatMap(() => groupIn(REMOTION_RULE, "file", id)),
      Option.map((rule) =>
        virtual(Option.getOrElse(Record.get(REMOTION_RULE_IDS, rule), () => rule)),
      ),
    ),
  load: pluginRule("src/remotion.ts"),
});

/** @hime5 oxlint-typed-rules.upstream-modules.upstream-plugins Every upstream plugin whose rule tests run against the ported rules. */
export const upstreamPlugins = [react, tanstack, drizzle, remotion] as const;
