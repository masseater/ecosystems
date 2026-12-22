/** @hime5 node-repo.test.skill-tasks-fixture.notes-program */
export const NOTES_PROGRAM = `import { Console, Effect, FileSystem, Schema } from "effect";

class NotesUnreadable extends Schema.TaggedError<NotesUnreadable>()("NotesUnreadable", {
  message: Schema.String,
}) {}

const file = globalThis.process.argv[2] ?? "";

export const program = Effect.gen(function* countLines() {
  const fs = yield* FileSystem.FileSystem;
  const text = yield* fs
    .readFileString(file)
    .pipe(Effect.mapError(() => NotesUnreadable.make({ message: \`cannot read \${file}\` })));
  yield* Console.log(String(text.split("\\n").filter((line) => line.length > 0).length));
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.notes-entry-run-main */
export const NOTES_ENTRY_RUN_MAIN = `import { runMain } from "@r_masseater/node-repo/node-main";

import { program } from "./program.ts";

runMain("notes")(program);
`;

/** @hime5 node-repo.test.skill-tasks-fixture.notes-entry-node-runtime */
export const NOTES_ENTRY_NODE_RUNTIME = `import { runMain } from "@effect/platform-node/NodeRuntime";
import { layer } from "@effect/platform-node/NodeServices";
import { Effect } from "effect";

import { program } from "./program.ts";

runMain(program.pipe(Effect.provide(layer)));
`;

/** @hime5 node-repo.test.skill-tasks-fixture.guard-program */
export const GUARD_PROGRAM = `import { blockHook, readHookInput } from "@r_masseater/node-repo/plugin-kit";
import { Effect, Schema } from "effect";

const PreToolUse = Schema.Struct({
  tool_name: Schema.String,
  tool_input: Schema.Struct({ command: Schema.optional(Schema.String) }),
});

export const guard = Effect.gen(function* guardBash() {
  const input = yield* readHookInput(PreToolUse);
  const command = input.tool_input.command ?? "";
  if (command.startsWith("npm ")) {
    return yield* blockHook("Use vp instead of npm.");
  }
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.guard-entry-run-hook */
export const GUARD_ENTRY_RUN_HOOK = `import { runHook } from "@r_masseater/node-repo/plugin-kit";

import { guard } from "./program.ts";

runHook("guard")(guard);
`;

/** @hime5 node-repo.test.skill-tasks-fixture.guard-entry-run-main */
export const GUARD_ENTRY_RUN_MAIN = `import { runMain } from "@r_masseater/node-repo/node-main";

import { guard } from "./program.ts";

runMain("guard")(guard);
`;

/** @hime5 node-repo.test.skill-tasks-fixture.search-prefixed */
export const SEARCH_PREFIXED = `import { asDocument, asQuery, embed } from "@r_masseater/node-repo/model-server";
import { dot } from "@r_masseater/quinvaro";

type ServerOptions = Parameters<typeof embed>[0];

export const closestNote = async (
  query: string,
  notes: readonly string[],
  server: Omit<ServerOptions, "texts">,
): Promise<string> => {
  const [queryVector = [], ...noteVectors] = await embed({
    ...server,
    texts: [asQuery(query), ...notes.map((text) => asDocument({ text }))],
  });
  const scores = noteVectors.map((vector) => dot(queryVector, vector));
  const best = scores.indexOf(Math.max(...scores));
  return notes[best] ?? "";
};
`;

/** @hime5 node-repo.test.skill-tasks-fixture.search-unprefixed */
export const SEARCH_UNPREFIXED = `import { embed } from "@r_masseater/node-repo/model-server";
import { dot } from "@r_masseater/quinvaro";

type ServerOptions = Parameters<typeof embed>[0];

export const closestNote = async (
  query: string,
  notes: readonly string[],
  server: Omit<ServerOptions, "texts">,
): Promise<string> => {
  const [queryVector = [], ...noteVectors] = await embed({ ...server, texts: [query, ...notes] });
  const scores = noteVectors.map((vector) => dot(queryVector, vector));
  const best = scores.indexOf(Math.max(...scores));
  return notes[best] ?? "";
};
`;

/** @hime5 node-repo.test.skill-tasks-fixture.search-one-batch */
export const SEARCH_ONE_BATCH = `import { asDocument, asQuery, embed } from "@r_masseater/node-repo/model-server";
import { dot } from "@r_masseater/quinvaro";

type ServerOptions = Parameters<typeof embed>[0];

export const closestNote = async (
  query: string,
  notes: readonly string[],
  server: Omit<ServerOptions, "texts">,
): Promise<string> => {
  const texts = [asQuery(query), ...notes.map((text) => asDocument({ text }))];
  const [queryVector = [], ...noteVectors] = await embed({ ...server, texts, batchSize: texts.length });
  const scores = noteVectors.map((vector) => dot(queryVector, vector));
  const best = scores.indexOf(Math.max(...scores));
  return notes[best] ?? "";
};
`;

/** @hime5 node-repo.test.skill-tasks-fixture.step-repository-path */
export const STEP_REPOSITORY_PATH = `import { getJson, writeOutputs } from "@r_masseater/node-repo/github-workflow";
import { Config, Effect, Schema } from "effect";

const PullRequest = Schema.Struct({ title: Schema.String, draft: Schema.Boolean });

export const pullRequestStep = Effect.gen(function* pullRequestStep() {
  const number = yield* Config.String("PR_NUMBER");
  const pull = yield* getJson(PullRequest)(\`pulls/\${number}\`);
  yield* writeOutputs({ title: pull.title, draft: String(pull.draft) });
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.step-full-path */
export const STEP_FULL_PATH = `import { getJson, writeOutputs } from "@r_masseater/node-repo/github-workflow";
import { Config, Effect, Schema } from "effect";

const PullRequest = Schema.Struct({ title: Schema.String, draft: Schema.Boolean });

export const pullRequestStep = Effect.gen(function* pullRequestStep() {
  const repository = yield* Config.String("GITHUB_REPOSITORY");
  const number = yield* Config.String("PR_NUMBER");
  const pull = yield* getJson(PullRequest)(\`repos/\${repository}/pulls/\${number}\`);
  yield* writeOutputs({ title: pull.title, draft: String(pull.draft) });
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.findings-finished */
export const FINDINGS_FINISHED = `import { finished } from "@r_masseater/node-repo/process";
import { Effect } from "effect";

export const lintFindings = (script: string) =>
  finished({ command: "node", args: [script] }).pipe(
    Effect.map(({ output, code }) => ({ clean: code === 0, report: output.trim() })),
  );
`;

/** @hime5 node-repo.test.skill-tasks-fixture.findings-output-of */
export const FINDINGS_OUTPUT_OF = `import { outputOf } from "@r_masseater/node-repo/process";
import { Effect } from "effect";

export const lintFindings = (script: string) =>
  outputOf({ command: "node", args: [script] }).pipe(
    Effect.map((report) => ({ clean: report === "", report })),
  );
`;

/** @hime5 node-repo.test.skill-tasks-fixture.add-script-merged */
export const ADD_SCRIPT_MERGED = `import { readPackageJson, updatePackageJson } from "@r_masseater/node-repo/kestrion/npm";
import { Effect } from "effect";

export const addScript = Effect.fn("addScript")(function* addScript(
  directory: string,
  name: string,
  command: string,
) {
  const { scripts } = yield* readPackageJson(directory);
  yield* updatePackageJson(directory, { scripts: { ...scripts, [name]: command } });
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.add-script-rewritten */
export const ADD_SCRIPT_REWRITTEN = `import { readPackageJson, writePackageJson } from "@r_masseater/node-repo/kestrion/npm";
import { Effect } from "effect";

export const addScript = Effect.fn("addScript")(function* addScript(
  directory: string,
  name: string,
  command: string,
) {
  const manifest = yield* readPackageJson(directory);
  const fields = { ...manifest, scripts: { ...manifest.scripts, [name]: command } } as Parameters<typeof writePackageJson>[1];
  yield* writePackageJson(directory, fields);
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.add-script-replaced */
export const ADD_SCRIPT_REPLACED = `import { updatePackageJson } from "@r_masseater/node-repo/kestrion/npm";
import { Effect } from "effect";

export const addScript = Effect.fn("addScript")(function* addScript(
  directory: string,
  name: string,
  command: string,
) {
  yield* updatePackageJson(directory, { scripts: { [name]: command } });
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.protocol-identified */
export const PROTOCOL_IDENTIFIED = `import { Schema } from "effect";

export const Kind = Schema.Literals(["note", "reply"]).annotate({ identifier: "Kind" });

export const Author = Schema.Struct({ displayName: Schema.String }).annotate({
  identifier: "Author",
});

export const Message = Schema.Struct({
  author: Author,
  kind: Kind,
  sentAt: Schema.Int,
}).annotate({ identifier: "Message" });
`;

/** @hime5 node-repo.test.skill-tasks-fixture.protocol-inline */
export const PROTOCOL_INLINE = `import { Schema } from "effect";

export const Kind = Schema.Literals(["note", "reply"]).annotate({ identifier: "Kind" });

export const Message = Schema.Struct({
  author: Schema.Struct({ displayName: Schema.String }),
  kind: Kind,
  sentAt: Schema.Int,
}).annotate({ identifier: "Message" });
`;

/** @hime5 node-repo.test.skill-tasks-fixture.rust-targets */
export const RUST_TARGETS = `import type { syncRust } from "@r_masseater/node-repo/effect2rs";

import * as protocol from "./protocol.ts";

type RustOutput = Parameters<typeof syncRust>[0][number];

export const rustTargets = (output: string): readonly RustOutput[] => [
  { output, header: "// @generated by rust-targets.ts. Do not edit.", definitions: protocol },
];
`;

/** @hime5 node-repo.test.skill-tasks-fixture.kv-name-literal */
export const KV_NAME_LITERAL = `import { nameLiteral, renderSegments, text } from "@r_masseater/node-repo/mapped-import";
import { mappedOutput } from "@r_masseater/node-repo/mapped-import/mapper";
import { contentImport } from "@r_masseater/node-repo/mapped-import/vite";
import { Effect, Option } from "effect";

type Mapped = Parameters<typeof mappedOutput>[0]["mapped"];
type Request = Parameters<typeof mappedOutput>[0]["request"];
type Issue = Extract<Mapped, { status: "error" }>["issues"][number];
type Segment = ReturnType<typeof text>;

interface Entry {
  readonly key: string;
  readonly value: string;
  readonly keyStart: number;
  readonly valueStart: number;
}

const parse = (content: string): { entries: Entry[]; issues: Issue[] } => {
  const entries: Entry[] = [];
  const issues: Issue[] = [];
  let start = 0;
  for (const line of content.split("\\n")) {
    const equals = line.indexOf("=");
    if (equals > 0) {
      entries.push({
        key: line.slice(0, equals),
        value: line.slice(equals + 1),
        keyStart: start,
        valueStart: start + equals + 1,
      });
    } else if (line.length > 0) {
      issues.push({ start, end: start + line.length, message: "expected key=value" });
    }
    start += line.length + 1;
  }
  return { entries, issues };
};

const FALLBACK = "declare const kv: Readonly<Record<string, string>>;\\nexport default kv;\\n";

export const kvMapped = (content: string): Mapped => {
  const { entries, issues } = parse(content);
  if (issues.length > 0) {
    return { status: "error", fallback: FALLBACK, issues };
  }
  const segments: Segment[] = [text("declare const kv: {\\n")];
  for (const { key, value, keyStart, valueStart } of entries) {
    segments.push(
      text("  readonly "),
      ...nameLiteral({ name: key, span: Option.some({ start: keyStart, end: keyStart + key.length }) }),
      text(": "),
      ...nameLiteral({
        name: value,
        span: Option.some({ start: valueStart, end: valueStart + value.length }),
      }),
      text(";\\n"),
    );
  }
  segments.push(text("};\\nexport default kv;\\n"));
  return { status: "ok", segments };
};

export const kvTransform = (request: Request) =>
  mappedOutput({ request, mapped: kvMapped(request.content) });

export const kvImport = () =>
  contentImport({
    name: "kv",
    extension: ".kv",
    load: ({ content }) =>
      Effect.sync(() => {
        const mapped = kvMapped(content);
        const values = Object.fromEntries(parse(content).entries.map(({ key, value }) => [key, value]));
        return {
          code: \`export default \${JSON.stringify(values)};\\n\`,
          declaration:
            mapped.status === "ok"
              ? Option.some(renderSegments({ content, segments: mapped.segments }))
              : Option.none(),
          watchFiles: [],
        };
      }),
  });
`;

/** @hime5 node-repo.test.skill-tasks-fixture.kv-quoted-verbatim */
export const KV_QUOTED_VERBATIM = `import { nameLiteral, renderSegments, text } from "@r_masseater/node-repo/mapped-import";
import { mappedOutput } from "@r_masseater/node-repo/mapped-import/mapper";
import { contentImport } from "@r_masseater/node-repo/mapped-import/vite";
import { Effect, Option } from "effect";

type Mapped = Parameters<typeof mappedOutput>[0]["mapped"];
type Request = Parameters<typeof mappedOutput>[0]["request"];
type Issue = Extract<Mapped, { status: "error" }>["issues"][number];
type Segment = ReturnType<typeof text>;

interface Entry {
  readonly key: string;
  readonly value: string;
  readonly keyStart: number;
  readonly valueStart: number;
}

const parse = (content: string): { entries: Entry[]; issues: Issue[] } => {
  const entries: Entry[] = [];
  const issues: Issue[] = [];
  let start = 0;
  for (const line of content.split("\\n")) {
    const equals = line.indexOf("=");
    if (equals > 0) {
      entries.push({
        key: line.slice(0, equals),
        value: line.slice(equals + 1),
        keyStart: start,
        valueStart: start + equals + 1,
      });
    } else if (line.length > 0) {
      issues.push({ start, end: start + line.length, message: "expected key=value" });
    }
    start += line.length + 1;
  }
  return { entries, issues };
};

const FALLBACK = "declare const kv: Readonly<Record<string, string>>;\\nexport default kv;\\n";

export const kvMapped = (content: string): Mapped => {
  const { entries, issues } = parse(content);
  if (issues.length > 0) {
    return { status: "error", fallback: FALLBACK, issues };
  }
  const segments: Segment[] = [text("declare const kv: {\\n")];
  for (const { key, value, keyStart, valueStart } of entries) {
    segments.push(
      text("  readonly "),
      text('"'),
      { kind: "verbatim", start: keyStart, end: keyStart + key.length },
      text('"'),
      text(": "),
      ...nameLiteral({
        name: value,
        span: Option.some({ start: valueStart, end: valueStart + value.length }),
      }),
      text(";\\n"),
    );
  }
  segments.push(text("};\\nexport default kv;\\n"));
  return { status: "ok", segments };
};

export const kvTransform = (request: Request) =>
  mappedOutput({ request, mapped: kvMapped(request.content) });

export const kvImport = () =>
  contentImport({
    name: "kv",
    extension: ".kv",
    load: ({ content }) =>
      Effect.sync(() => {
        const mapped = kvMapped(content);
        const values = Object.fromEntries(parse(content).entries.map(({ key, value }) => [key, value]));
        return {
          code: \`export default \${JSON.stringify(values)};\\n\`,
          declaration:
            mapped.status === "ok"
              ? Option.some(renderSegments({ content, segments: mapped.segments }))
              : Option.none(),
          watchFiles: [],
        };
      }),
  });
`;

/** @hime5 node-repo.test.skill-tasks-fixture.metered-rules-module-url */
export const METERED_RULES_MODULE_URL = `import { usageMeter } from "@r_masseater/node-repo/usage-meter";

export const rules = usageMeter(import.meta.url).rules({
  "no-foo": { meta: {}, create: () => ({}) },
  "no-bar": { meta: {}, create: () => ({}) },
});
`;

/** @hime5 node-repo.test.skill-tasks-fixture.metered-rules-package-name */
export const METERED_RULES_PACKAGE_NAME = `import { usageMeter } from "@r_masseater/node-repo/usage-meter";

export const rules = usageMeter("my-rules").rules({
  "no-foo": { meta: {}, create: () => ({}) },
  "no-bar": { meta: {}, create: () => ({}) },
});
`;
