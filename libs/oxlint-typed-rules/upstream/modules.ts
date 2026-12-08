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

/** @hime5 oxlint-typed-rules.upstream-modules.react-spec */
const REACT_SPEC =
  /\/upstream\/react\/plugins\/eslint-plugin-react-(?<plugin>[a-z-]+)\/src\/rules\/(?<rule>[^/]+)\/[^/]+\.spec\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.react */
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

/** @hime5 oxlint-typed-rules.upstream-modules.tanstack-test */
const TANSTACK_TEST = /\/upstream\/tanstack-(?<plugin>query|router)\/src\/__tests__\/[^/]+\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.tanstack-rule */
const TANSTACK_RULE = /^\.\.\/rules\/(?<rule>[^/]+)\/\k<rule>\.rule$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.parser */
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

/** @hime5 oxlint-typed-rules.upstream-modules.tanstack */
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

/** @hime5 oxlint-typed-rules.upstream-modules.drizzle-test */
const DRIZZLE_TEST = /\/upstream\/drizzle\/tests\/[^/]+\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.drizzle-rule */
const DRIZZLE_RULE = /^\.\.\/src\/(?<rule>[a-z-]+)$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.drizzle */
const drizzle = upstreamModules({
  name: "drizzle",
  resolve: (id, importer) =>
    Option.liftPredicate(importer, (candidate) => DRIZZLE_TEST.test(candidate)).pipe(
      Option.flatMap(() => groupIn(DRIZZLE_RULE, "rule", id)),
      Option.map(virtual),
    ),
  load: pluginRule("src/drizzle.ts"),
});

/** @hime5 oxlint-typed-rules.upstream-modules.remotion-test */
const REMOTION_TEST = /\/upstream\/remotion\/src\/tests\/[^/]+\.test\.ts$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.remotion-rule */
const REMOTION_RULE = /^\.\.\/rules\/(?<file>[a-z0-9-]+)$/u;

/** @hime5 oxlint-typed-rules.upstream-modules.remotion-rule-ids */
const REMOTION_RULE_IDS: Readonly<Record<string, string>> = {
  "no-duration-frames-infinity": "duration-in-frames",
  "no-from-0": "from-0",
  "v4-import": "v4-config-import",
};

/** @hime5 oxlint-typed-rules.upstream-modules.remotion */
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

/** @hime5 oxlint-typed-rules.upstream-modules.upstream-plugins */
export const upstreamPlugins = [react, tanstack, drizzle, remotion] as const;
