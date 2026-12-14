---
name: write-typed-rule
description: Use when writing a new oxlint or `vp lint` rule that must know the TypeScript type or symbol of an expression, such as reporting a call by what its argument's type is rather than by its spelling, with @r_masseater/oxlint-typed-rules. Covers withTypeInformation, TypedContext and ParserServices, reading types through the TypeScript 7 (tsrs) checker, and the failures of an unwrapped rule. Enabling the TanStack, Drizzle, Remotion or ESLint React rules that the package already ports is a separate task.
---

# write-typed-rule

oxlint gives a JS plugin rule no type information: `context.sourceCode.parserServices` is an empty object.
`withTypeInformation` from `@r_masseater/oxlint-typed-rules` wraps a rule so that, for each linted file, the rule's context carries `parserServices` backed by a TypeScript 7 program built with `tsrs`.

## 前提

- <skill:@r_masseater/oxlint-typed-rules#add-ported-rules> covers installing the package with its peers `tsrs` and `effect`, registering a plugin in `jsPlugins`, and how the program for each file is found.
- Sources: [typed-rule.ts](../../src/typed-rule/typed-rule.ts), [parser-services.ts](../../src/typed-rule/parser-services.ts), [compat.ts](../../src/compat.ts), [compat-type.ts](../../src/compat-type.ts), [compat-symbol.ts](../../src/compat-symbol.ts), [index.ts](../../src/index.ts)

## Setup

A plugin file whose rule reports `JSON.stringify` on a `Map` or `Set`, which serialize to `{}`. It reads the argument's type, so it also catches `ReadonlyMap<string, number> | undefined`:

```ts
import { withTypeInformation } from "@r_masseater/oxlint-typed-rules";
import type { ParserServices, TypedContext } from "@r_masseater/oxlint-typed-rules";
import type { ESTree, Plugin, Visitor } from "vite-plus/lint/plugins";

type CheckedType = ReturnType<ParserServices["getTypeAtLocation"]>;

const COLLECTIONS: ReadonlySet<string> = new Set(["Map", "Set", "ReadonlyMap", "ReadonlySet"]);

const collectionIn = (type: CheckedType): string | undefined => {
  const members = type.isUnion() ? type.types : [type];
  return members
    .map((member) => member.getSymbol()?.getName())
    .find((name) => name !== undefined && COLLECTIONS.has(name));
};

const isJsonStringify = (callee: ESTree.Expression): boolean =>
  callee.type === "MemberExpression" &&
  callee.object.type === "Identifier" &&
  callee.object.name === "JSON" &&
  callee.property.type === "Identifier" &&
  callee.property.name === "stringify";

const noStringifyCollection = withTypeInformation({
  meta: {
    type: "problem",
    messages: { collection: "JSON.stringify turns a {{name}} into {}." },
    schema: [],
  },
  create: (context: TypedContext): Visitor => {
    const services = context.sourceCode.parserServices;
    if (services === undefined) {
      return {};
    }
    return {
      CallExpression: (node: ESTree.CallExpression) => {
        const [value] = node.arguments;
        if (
          !isJsonStringify(node.callee) ||
          value === undefined ||
          value.type === "SpreadElement"
        ) {
          return;
        }
        const name = collectionIn(services.getTypeAtLocation(value));
        if (name !== undefined) {
          context.report({ node: value, messageId: "collection", data: { name } });
        }
      },
    };
  },
});

const plugin: Plugin = {
  meta: { name: "serialize" },
  rules: { "no-stringify-collection": noStringifyCollection },
};

export default plugin;
```

Register the file as a local plugin and enable the rule with the plugin's `meta.name` as prefix:

```ts
import { defineConfig } from "vite-plus";

export default defineConfig({
  lint: {
    jsPlugins: ["./lint/serialize.ts"],
    rules: { "serialize/no-stringify-collection": "error" },
  },
});
```

Result: `vp lint` reports `serialize(no-stringify-collection)` on `JSON.stringify(new Set(["a"]))` and stays quiet on `JSON.stringify(["a"])`.

## Core Patterns

### Read what `parserServices` offers

`withTypeInformation(rule)` takes `{ meta, create }` and returns a rule for `rules` of a plugin. Inside `create`, `context.sourceCode.parserServices` has:

| Member                                  | Gives                                                                                                                                                                                     |
| --------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `getTypeAtLocation(esTreeNode)`         | the type of an ESTree node                                                                                                                                                                |
| `getSymbolAtLocation(esTreeNode)`       | its symbol, or `undefined`                                                                                                                                                                |
| `esTreeNodeToTSNodeMap.get(esTreeNode)` | the deepest `tsrs` node with exactly the same range, or the source file when none has it                                                                                                  |
| `tsNodeToESTreeNodeMap.get(tsNode)`     | the ESTree node with the same range, or `undefined` when the `tsrs` node is in another file                                                                                               |
| `program.getTypeChecker()`              | a checker with `getTypeAtLocation`, `getSymbolAtLocation`, `getAliasedSymbol`, `getTypeOfSymbol`, `getBaseConstraintOfType`, `getAwaitedType`, `getFullyQualifiedName` and `typeToString` |
| `program.native`                        | the `tsrs` project, whose `checker` is the full TypeScript 7 checker                                                                                                                      |

The type is typed `ParserServices | undefined`. With `withTypeInformation` it is always set when `create` runs, because the wrapper returns an empty visitor itself for a file that has no program; the `undefined` check only narrows the type.

### Use the narrow type surface, then `native` for the rest

A type from `getTypeAtLocation` mirrors the old `typescript` API for what typescript-eslint rules read: `flags`, `symbol` and `getSymbol()`, `aliasSymbol`, `types`, `isUnion()`, `isLiteral()`, `isStringLiteral()`, `isNumberLiteral()`, `intrinsicName`, `value`, `getProperty(name)`, `getProperties()` and `getCallSignatures()`. A symbol has `name`, `getName()`, `flags`, `declarations` and `getDeclarations()`.
For anything else, use `type.native`, a `tsrs` `Type` with methods such as `isUnionType()`, `isIntersectionType()`, `isObjectType()` and `getTypes()`, together with `services.program.native.checker`:

```ts
import type { ParserServices } from "@r_masseater/oxlint-typed-rules";
import type { ESTree } from "vite-plus/lint/plugins";

export const describeType = (services: ParserServices, node: ESTree.Expression): string => {
  const type = services.getTypeAtLocation(node).native;
  const checker = services.program.native.checker;
  return type.isIntersectionType()
    ? `intersection ${checker.typeToString(type)}`
    : checker.typeToString(type);
};
```

Take `SyntaxKind`, the node guards and the flag enums from `tsrs/ast`, `tsrs/ast/is` and `tsrs/sync`: the nodes and types come from `tsrs`, not from the `typescript` package.

## Common Mistakes

### HIGH: Exporting the rule without `withTypeInformation`

```ts
import type { TypedContext } from "@r_masseater/oxlint-typed-rules";
import type { Visitor } from "vite-plus/lint/plugins";

export const unwrapped = {
  meta: { type: "problem", messages: {}, schema: [] },
  create: (context: TypedContext): Visitor => {
    const services = context.sourceCode.parserServices;
    if (services === undefined) {
      return {};
    }
    return { CallExpression: (node) => void services.getTypeAtLocation(node) };
  },
};
```

oxlint sets `parserServices` to `{}`, so the `undefined` check passes and every file fails with `Error running JS plugin ... TypeError: services.getTypeAtLocation is not a function`, and the rule reports nothing. Wrap every rule that reads `parserServices` with `withTypeInformation` (see [typed-rule.ts](../../src/typed-rule/typed-rule.ts)).

### HIGH: Calling `typescript` or `tsrs` type methods on the compat type

`services.getTypeAtLocation(node).isUnionType()` throws `isUnionType is not a function`, which stops the plugin for the whole file. Call `isUnion()` on the compat type, or `isUnionType()` on `type.native` ([compat-type.ts](../../src/compat-type.ts)).

### HIGH: Reading the symbol of a possibly undefined value

A union such as `Map<string, number> | undefined` has no symbol, so `getSymbol()` returns `undefined` and the rule misses the case. Check `isUnion()` and look at each of `type.types`, as `collectionIn` does in Setup.

### MEDIUM: Mapping a declaration back to ESTree

`symbol.getDeclarations()` returns `tsrs` nodes that often live in another file, such as `lib.es2015.collection.d.ts`, and `tsNodeToESTreeNodeMap.get` returns `undefined` for them. Report on the ESTree node you are visiting, and read other files through the `tsrs` node, for example `declaration.getSourceFile().fileName`.

## Completion

1. Lint a file with one case the rule must report and one it must leave alone. The report names the rule as `<meta.name>(<rule>)`.
2. An `Error running JS plugin` line names the failing call: a `... is not a function` on a `parserServices` member means the rule is not wrapped, and on a type method means a `typescript` or `tsrs` method was called on the compat type.
3. No report and no error: check the case's type with `services.program.getTypeChecker().typeToString(type)` in a temporary report message; a union or alias often explains the miss.
