import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { toJson } from "@r_masseater/node-repo/text";
import { Effect, FileSystem, Option, Record, pipe } from "effect";
import type { Rule } from "vite-plus/lint/plugins";
import { RuleTester } from "vite-plus/lint/plugins-dev";

import plugin from "./tanstack-start.ts";

/**
 * Small React project of server and client components written to disk so the type-aware TanStack
 * Start rules have real types to read.
 * @hime5 oxlint-typed-rules.test.tanstack-start.fixtures
 */
const FIXTURES = {
  "tsconfig.json": toJson({
    compilerOptions: {
      jsx: "react-jsx",
      module: "preserve",
      moduleResolution: "bundler",
      strict: true,
    },
    files: [
      "stateful-widget.tsx",
      "plain-widget.tsx",
      "render-stateful.tsx",
      "render-plain.tsx",
      "async-note.tsx",
      "client-page.tsx",
      "route.tsx",
    ],
  }),
  "stateful-widget.tsx":
    'import { useState } from "react";\n\nexport const StatefulWidget = () => {\n  const [count] = useState(0);\n  return <p onClick={() => count}>{count}</p>;\n};\n',
  "plain-widget.tsx": "export const PlainWidget = () => <p>plain</p>;\n",
  "render-stateful.tsx":
    'import { renderServerComponent } from "@tanstack/react-start/rsc";\nimport { StatefulWidget } from "./stateful-widget";\n\nexport const render = () => renderServerComponent(<StatefulWidget />);\n',
  "render-plain.tsx":
    'import { renderServerComponent } from "@tanstack/react-start/rsc";\nimport { PlainWidget } from "./plain-widget";\n\nexport const render = () => renderServerComponent(<PlainWidget />);\n',
  "async-note.tsx":
    "export const AsyncNote = async () => {\n  await Promise.resolve();\n  return <p>note</p>;\n};\n",
  "client-page.tsx":
    'import { AsyncNote } from "./async-note";\n\nexport const ClientPage = () => {\n  return <main><AsyncNote /></main>;\n};\n',
  "route.tsx":
    'import { createFileRoute } from "@tanstack/react-router";\nimport { ClientPage } from "./client-page";\n\nexport const Route = createFileRoute("/")({ component: ClientPage });\n',
} as const;

/** Source files of the fixture project, excluding its tsconfig. */
type FixtureName = Exclude<keyof typeof FIXTURES, "tsconfig.json">;

/**
 * Folder where the fixture project is written before the rules run.
 * @hime5 oxlint-typed-rules.test.tanstack-start.fixture-directory
 */
const FIXTURE_DIRECTORY = new URL("../.fixtures/", import.meta.url).pathname;

/**
 * Writes every fixture file to disk so the type checker can resolve imports between them.
 * @hime5 oxlint-typed-rules.test.tanstack-start.write-fixtures
 */
const writeFixtures = Effect.gen(function* writeFixtures() {
  const fs = yield* FileSystem.FileSystem;
  yield* fs.makeDirectory(FIXTURE_DIRECTORY, { recursive: true });
  yield* Effect.forEach(
    Record.toEntries(FIXTURES),
    ([name, code]) => fs.writeFileString(`${FIXTURE_DIRECTORY}${name}`, code),
    { concurrency: 1 },
  );
});

/** Gives the on-disk path and contents of a fixture as a RuleTester case. */
const fixture = (name: FixtureName): Readonly<{ filename: string; code: string }> => ({
  filename: `${FIXTURE_DIRECTORY}${name}`,
  code: FIXTURES[name],
});

/** Looks up a rule of the plugin, failing loudly when it is not exported. */
const rule = (name: string): Rule =>
  pipe(
    Record.get(plugin.rules, name),
    Option.getOrThrowWith(() => new Error(`rule ${name} is missing`)),
  );

/** Stand-in for describe and it that runs the body at once inside the Effect test. */
const runImmediately = (_name: string, body: () => void): void => {
  body();
};

/** RuleTester's describe and it functions, saved so they can be put back. */
type Hooks = Readonly<{ describe: typeof RuleTester.describe; it: typeof RuleTester.it }>;

/**
 * Swaps RuleTester's describe and it for immediate runners and returns the originals.
 * @hime5 oxlint-typed-rules.test.tanstack-start.immediate-hooks
 */
const immediateHooks = Effect.sync((): Hooks => {
  const previous = { describe: RuleTester.describe, it: RuleTester.it };
  RuleTester.describe = runImmediately;
  RuleTester.it = runImmediately;
  return previous;
});

/** Puts RuleTester's original describe and it back after the cases ran. */
const restoreHooks = (previous: Hooks): Effect.Effect<void> =>
  Effect.sync(() => {
    RuleTester.describe = previous.describe;
    RuleTester.it = previous.it;
  });

/** Runs rule cases with a tester that parses TSX. */
const runWith = (run: (tester: Readonly<RuleTester>) => void): Effect.Effect<void> =>
  Effect.sync(() => {
    run(new RuleTester({ languageOptions: { parserOptions: { lang: "tsx" } } }));
  });

/** Writes the fixtures, then runs rule cases with immediate hooks that are restored afterwards. */
const runRuleTests = (
  run: (tester: Readonly<RuleTester>) => void,
): Effect.Effect<void, Effect.Error<typeof writeFixtures>, Effect.Services<typeof writeFixtures>> =>
  writeFixtures.pipe(
    Effect.andThen(Effect.acquireUseRelease(immediateHooks, () => runWith(run), restoreHooks)),
  );

/**
 * Checks that rendering a component with hooks and event handlers as a server component is flagged
 * while a plain one passes.
 * @hime5 oxlint-typed-rules.test.tanstack-start.flags-client-code-in-server-components
 */
const flagsClientCodeInServerComponents = runRuleTests((tester) => {
  tester.run("no-client-code-in-server-component", rule("no-client-code-in-server-component"), {
    valid: [fixture("render-plain.tsx"), fixture("plain-widget.tsx")],
    invalid: [
      {
        ...fixture("render-stateful.tsx"),
        errors: [
          { messageId: "hookInServerComponent", line: 4, column: 28 },
          { messageId: "eventHandlerInServerComponent", line: 4, column: 28 },
        ],
      },
    ],
  });
});

/**
 * Checks that an async component, both where defined and where a client page renders it, is
 * flagged.
 * @hime5 oxlint-typed-rules.test.tanstack-start.flags-async-client-components
 */
const flagsAsyncClientComponents = runRuleTests((tester) => {
  tester.run("no-async-client-component", rule("no-async-client-component"), {
    valid: [fixture("plain-widget.tsx")],
    invalid: [
      {
        ...fixture("client-page.tsx"),
        errors: [{ messageId: "asyncClientComponentUsage", line: 4, column: 15 }],
      },
      {
        ...fixture("async-note.tsx"),
        errors: [{ messageId: "asyncClientComponentDefinition", line: 1, column: 13 }],
      },
    ],
  });
});

layer(nodeServices)("tanstack-start rules with type information", (it) => {
  it.effect(
    "no-client-code-in-server-component flags hooks and handlers",
    () => flagsClientCodeInServerComponents,
  );

  it.effect(
    "no-async-client-component flags async components rendered on the client",
    () => flagsAsyncClientComponents,
  );
});
