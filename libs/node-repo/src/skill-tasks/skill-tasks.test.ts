import { layer as nodeServices } from "@effect/platform-node/NodeServices";
import { describe, expect, layer } from "@effect/vitest";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Option,
  Path,
  Record as Rec,
  Schema,
  Stream,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";

import { toJson } from "#/json-text.ts";
import { readRawPackageJson, writePackageJson } from "#/read-npm/index.ts";
import type { PackageJsonFields, PackageJsonUnreadable } from "#/read-npm/index.ts";
import { talliesIn } from "#/usage-report.ts";

import {
  ADD_SCRIPT_MERGED,
  ADD_SCRIPT_REPLACED,
  ADD_SCRIPT_REWRITTEN,
  FINDINGS_FINISHED,
  FINDINGS_OUTPUT_OF,
  GUARD_ENTRY_RUN_HOOK,
  GUARD_ENTRY_RUN_MAIN,
  GUARD_PROGRAM,
  KV_NAME_LITERAL,
  KV_QUOTED_VERBATIM,
  METERED_RULES_MODULE_URL,
  METERED_RULES_PACKAGE_NAME,
  NOTES_ENTRY_NODE_RUNTIME,
  NOTES_ENTRY_RUN_MAIN,
  NOTES_PROGRAM,
  PROTOCOL_IDENTIFIED,
  PROTOCOL_INLINE,
  RUST_TARGETS,
  SEARCH_ONE_BATCH,
  SEARCH_PREFIXED,
  SEARCH_UNPREFIXED,
  STEP_FULL_PATH,
  STEP_REPOSITORY_PATH,
} from "./skill-tasks.test.fixture.ts";

/** @hime5 node-repo.test.skill-tasks.package-directory */
const PACKAGE_DIRECTORY = new URL("../../", import.meta.url);

/** @hime5 node-repo.test.skill-tasks.linked-packages */
const LINKED_PACKAGES = ["effect", "@effect/platform-node"] as const;

/** @hime5 node-repo.test.skill-tasks.success */
const SUCCESS = 0;

/** @hime5 node-repo.test.skill-tasks.failure */
const FAILURE = 1;

/** @hime5 node-repo.test.skill-tasks.blocking */
const BLOCKING = 2;

/** @hime5 node-repo.test.skill-tasks.filler-notes */
const FILLER_NOTES = 38;

/** @hime5 node-repo.test.skill-tasks.notes */
const NOTES: readonly string[] = [...Arr.replicate("ccc", FILLER_NOTES), "aaaa", "bbbb"];

/** @hime5 node-repo.test.skill-tasks.idle-millis */
const IDLE_MILLIS = 1000;

/** @hime5 node-repo.test.skill-tasks.module-manifest */
const MODULE_MANIFEST: PackageJsonFields = { type: "module" };

/** @hime5 node-repo.test.skill-tasks.readonly-prefix */
const READONLY_PREFIX = "  readonly ";

/** @hime5 node-repo.test.skill-tasks.member-end */
const MEMBER_END = ";";

/** @hime5 node-repo.test.skill-tasks.query-text */
const QUERY_TEXT = "task: search result | query: bbb a";

/** @hime5 node-repo.test.skill-tasks.finished */
interface Finished {
  readonly code: number;
  readonly stdout: string;
  readonly stderr: string;
}

/** @hime5 node-repo.test.skill-tasks.run-options */
interface RunOptions {
  readonly stdin?: string;
  readonly env?: Readonly<Record<string, string>>;
}

/** @hime5 node-repo.test.skill-tasks.workspace-files */
interface WorkspaceFiles {
  readonly files: Readonly<Record<string, string>>;
  readonly manifests?: Readonly<Record<string, PackageJsonFields>>;
}

/** @hime5 node-repo.test.skill-tasks.json-text */
const JsonText = Schema.fromJsonString(Schema.Unknown);

const decodeJson = Schema.decodeUnknownEffect(JsonText);

const decodeJsonOption = Schema.decodeUnknownOption(JsonText);

const textOf = <Failure>(
  stream: Stream.Stream<Uint8Array, Failure>,
): Effect.Effect<string, Failure> => stream.pipe(Stream.decodeText(), Stream.mkString);

const linkPackages = Effect.fn("linkPackages")(function* linkPackages(root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const packageDirectory = yield* path.fromFileUrl(PACKAGE_DIRECTORY);
  const modules = path.join(root, "node_modules");
  yield* fs.makeDirectory(path.join(modules, "@r_masseater"), { recursive: true });
  yield* fs.makeDirectory(path.join(modules, "@effect"), { recursive: true });
  yield* fs.symlink(packageDirectory, path.join(modules, "@r_masseater", "node-repo"));
  const link = (name: string): Effect.Effect<void, PlatformError.PlatformError> =>
    fs
      .realPath(path.join(packageDirectory, "node_modules", name))
      .pipe(Effect.flatMap((target) => fs.symlink(target, path.join(modules, name))));
  yield* Effect.forEach(LINKED_PACKAGES, link, { concurrency: 1, discard: true });
});

const workspace = Effect.fn("workspace")(function* workspace({
  files,
  manifests = {},
}: WorkspaceFiles) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* fs.makeTempDirectoryScoped();
  yield* linkPackages(root);
  const write = ([name, content]: readonly [string, string]): Effect.Effect<
    void,
    PlatformError.PlatformError
  > => {
    const file = path.join(root, name);
    const directory = path.dirname(file);
    return fs
      .makeDirectory(directory, { recursive: true })
      .pipe(Effect.andThen(fs.writeFileString(file, content)));
  };
  const manifest = ([directory, fields]: readonly [string, PackageJsonFields]): Effect.Effect<
    void,
    PlatformError.PlatformError | PackageJsonUnreadable
  > => {
    const target = path.join(root, directory);
    return fs
      .makeDirectory(target, { recursive: true })
      .pipe(Effect.andThen(writePackageJson(target, fields)));
  };
  yield* writePackageJson(root, MODULE_MANIFEST);
  yield* Effect.forEach(Rec.toEntries(files), write, { concurrency: 1, discard: true });
  yield* Effect.forEach(Rec.toEntries(manifests), manifest, { concurrency: 1, discard: true });
  return root;
});

const run = (
  root: string,
  args: readonly string[],
  options: RunOptions = {},
): Effect.Effect<Finished, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.gen(function* runNode() {
    const input = new TextEncoder().encode(options.stdin ?? "");
    const handle = yield* ChildProcess.make(process.execPath, args, {
      cwd: root,
      env: options.env,
      extendEnv: true,
      stdin: Stream.succeed(input),
    });
    const [stdout, stderr, code] = yield* Effect.all(
      [textOf(handle.stdout), textOf(handle.stderr), handle.exitCode],
      { concurrency: "unbounded" },
    );
    const finished: Finished = { code, stdout, stderr };
    return finished;
  }).pipe(Effect.scoped);

const evaluated = (
  root: string,
  script: string,
  options: RunOptions = {},
): Effect.Effect<Finished, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  run(root, ["--input-type=module", "--eval", script], options);

const jsonOf = (finished: Finished): Effect.Effect<unknown, Schema.SchemaError> => {
  expect(finished.stderr).toBe("");

  return decodeJson(finished.stdout);
};

const notesCli = Effect.fn("notesCli")(function* notesCli(entry: string) {
  const root = yield* workspace({
    files: { "program.ts": NOTES_PROGRAM, "cli.ts": entry, "notes.txt": "one\ntwo\nthree\n" },
  });
  const read = yield* run(root, ["cli.ts", "notes.txt"]);
  const missing = yield* run(root, ["cli.ts", "missing.txt"]);
  return { read, missing };
});

const guardHook = Effect.fn("guardHook")(function* guardHook(entry: string) {
  const root = yield* workspace({ files: { "program.ts": GUARD_PROGRAM, "guard.ts": entry } });
  const blocked = yield* run(root, ["guard.ts"], {
    stdin: '{"tool_name":"Bash","tool_input":{"command":"npm install"}}',
  });
  const allowed = yield* run(root, ["guard.ts"], {
    stdin: '{"tool_name":"Bash","tool_input":{"command":"vp install"}}',
  });
  return { blocked, allowed };
});

const fakeEngine = (log: string): string => `import { appendFileSync } from "node:fs";
import { Effect, Layer } from "effect";
import { Engine } from ${toJson(import.meta.resolve("#/model-engine/index.ts"))};

const bodyOf = (text) => text.split(/ \\| (?:query|text): /u).at(-1);
const count = (text, letter) => bodyOf(text).split(letter).length - 1;
const logged = (text) => JSON.stringify(text) + "\\n";

export const layer = Layer.succeed(
  Engine,
  Engine.of({
    load: () => Effect.void,
    embed: ({ texts }) =>
      Effect.sync(() => {
        appendFileSync(${toJson(log)}, texts.map(logged).join(""));
        return texts.map((text) => [count(text, "a"), count(text, "b")]);
      }),
  }),
);
`;

const embeddedTexts = Effect.fn("embeddedTexts")(function* embeddedTexts(log: string) {
  const fs = yield* FileSystem.FileSystem;
  const embedded = yield* fs.readFileString(log).pipe(Effect.orElseSucceed(() => ""));
  return pipe(
    embedded,
    Str.split("\n"),
    Arr.filter(Str.isNonEmpty),
    Arr.flatMap((line) => Option.toArray(decodeJsonOption(line))),
  );
});

const fakeModelServer = Effect.fn("fakeModelServer")(function* fakeModelServer(root: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const log = path.join(root, "embedded.log");
  const engine = path.join(root, "engine.ts");
  yield* fs.writeFileString(engine, fakeEngine(log));
  const server = {
    socket: path.join(root, "model.sock"),
    cache: path.join(root, "cache"),
    engine,
    idleMillis: IDLE_MILLIS,
  };
  return { log, server };
});

const closestNote = Effect.fn("closestNote")(function* closestNote(solution: string) {
  const root = yield* workspace({ files: { "search.ts": solution } });
  const { log, server } = yield* fakeModelServer(root);
  const finished = yield* evaluated(
    root,
    `import { closestNote } from "./search.ts";
try {
  const note = await closestNote("bbb a", ${toJson(NOTES)}, ${toJson(server)});
  console.log(JSON.stringify({ note }));
} catch (error) {
  console.log(JSON.stringify({ error: String(error) }));
}`,
  );
  const [query, ...documents] = yield* embeddedTexts(log);
  return { result: yield* jsonOf(finished), query, documents };
});

const pullRequestStep = Effect.fn("pullRequestStep")(function* pullRequestStep(solution: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* workspace({ files: { "step.ts": solution } });
  const output = path.join(root, "github-output");
  const finished = yield* evaluated(
    root,
    `import { layer } from "@effect/platform-node/NodeServices";
import { Effect, Exit, Layer } from "effect";
import { HttpClient, HttpClientResponse } from "effect/http";
import { pullRequestStep } from "./step.ts";

const requests = [];
const client = HttpClient.make((request) => {
  requests.push({ url: request.url, authorization: request.headers.authorization });
  const known = request.url === "https://api.github.com/repos/octo/app/pulls/7";
  const body = known ? { number: 7, title: "Fix login", draft: false } : { message: "Not Found" };
  return Effect.succeed(
    HttpClientResponse.fromWeb(request, new Response(JSON.stringify(body), { status: known ? 200 : 404 })),
  );
});
const exit = await Effect.runPromiseExit(
  pullRequestStep.pipe(Effect.provide(Layer.mergeAll(layer, Layer.succeed(HttpClient.HttpClient, client)))),
);
console.log(JSON.stringify({ requests, succeeded: Exit.isSuccess(exit) }));`,
    {
      env: {
        GITHUB_REPOSITORY: "octo/app",
        GH_TOKEN: "token-for-test",
        GITHUB_OUTPUT: output,
        PR_NUMBER: "7",
      },
    },
  );
  const outputs = yield* fs.readFileString(output).pipe(Effect.orElseSucceed(() => ""));
  return { result: yield* jsonOf(finished), outputs };
});

const lintFindings = Effect.fn("lintFindings")(function* lintFindings(solution: string) {
  const root = yield* workspace({
    files: {
      "findings.ts": solution,
      "dirty.js": 'console.log("a.ts:1 unused variable"); process.exit(1);\n',
      "clean.js": "process.exit(0);\n",
    },
  });
  const finished = yield* evaluated(
    root,
    `import { layer } from "@effect/platform-node/NodeServices";
import { Effect } from "effect";
import { lintFindings } from "./findings.ts";

const outcome = (script) =>
  lintFindings(script).pipe(
    Effect.map((found) => ({ found })),
    Effect.catch((error) => Effect.succeed({ failed: error._tag })),
    Effect.provide(layer),
  );
const dirty = await Effect.runPromise(outcome("dirty.js"));
const clean = await Effect.runPromise(outcome("clean.js"));
console.log(JSON.stringify({ dirty, clean }));`,
  );
  return yield* jsonOf(finished);
});

const addScript = Effect.fn("addScript")(function* addScript(solution: string) {
  const path = yield* Path.Path;
  const root = yield* workspace({
    files: { "add-script.ts": solution },
    manifests: { app: { name: "app", type: "module", scripts: { build: "vp pack" } } },
  });
  const finished = yield* evaluated(
    root,
    `import { Effect } from "effect";
import { addScript } from "./add-script.ts";

await Effect.runPromise(addScript("app", "test", "vp test run"));`,
  );

  expect(finished).toStrictEqual({ code: SUCCESS, stdout: "", stderr: "" });

  return yield* readRawPackageJson(path.join(root, "app"));
});

const syncProtocol = Effect.fn("syncProtocol")(function* syncProtocol(protocol: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* workspace({
    files: { "protocol.ts": protocol, "rust-targets.ts": RUST_TARGETS },
  });
  const finished = yield* evaluated(
    root,
    `import { syncRust } from "@r_masseater/node-repo/effect2rs";
import { Effect } from "effect";
import { rustTargets } from "./rust-targets.ts";

const targets = rustTargets("rust/src/protocol.rs");
const outcome = (check) =>
  syncRust(targets, { check }).pipe(
    Effect.as("passed"),
    Effect.catch((error) => Effect.succeed(error._tag)),
  );
const written = await Effect.runPromise(outcome(false));
const checked = await Effect.runPromise(outcome(true));
console.log(JSON.stringify({ written, checked }));`,
  );
  const rust = yield* fs
    .readFileString(path.join(root, "rust", "src", "protocol.rs"))
    .pipe(Effect.orElseSucceed(() => ""));
  return { result: yield* jsonOf(finished), rust };
});

const kvFiles = Effect.fn("kvFiles")(function* kvFiles(solution: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* workspace({
    files: { "kv.ts": solution, "sample.kv": 'say"hi=hello\nplain=two\n' },
  });
  const finished = yield* evaluated(
    root,
    `import { readFileSync } from "node:fs";
import { kvImport, kvTransform } from "./kv.ts";

const sample = "sample.kv";
const content = readFileSync(sample, "utf8");
const broken = kvTransform({ fileName: "broken.kv", content: "ok=1\\nbroken\\n", positionEncoding: "utf-16" });
const plugin = kvImport();
const { code } = await plugin.transform.handler.call({ addWatchFile: () => {} }, content, sample);
const loaded = await import("data:text/javascript," + encodeURIComponent(code));
console.log(JSON.stringify({ diagnostics: broken.diagnostics ?? [], values: loaded.default }));`,
  );
  const written = yield* fs
    .readFileString(path.join(root, "sample.d.kv.ts"))
    .pipe(Effect.orElseSucceed(() => ""));
  return { result: yield* jsonOf(finished), written };
});

const memberOf = (line: string): Option.Option<readonly [unknown, unknown]> => {
  const member = pipe(line, Str.slice(READONLY_PREFIX.length, -MEMBER_END.length), Str.split(": "));
  const [key, value = ""] = member;
  return Option.all([decodeJsonOption(key), decodeJsonOption(value)]);
};

const literalsIn = (declaration: string): Option.Option<readonly (readonly [unknown, unknown])[]> =>
  pipe(
    declaration,
    Str.split("\n"),
    Arr.filter(Str.startsWith(READONLY_PREFIX)),
    Arr.map(memberOf),
    Option.all,
  );

const meteredRules = Effect.fn("meteredRules")(function* meteredRules(rules: string) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* workspace({
    files: { "my-rules/index.ts": rules },
    manifests: { "my-rules": { name: "my-rules", version: "1.2.0", type: "module" } },
  });
  const spool = path.join(root, "spool");
  const finished = yield* evaluated(
    root,
    `import { rules } from "./my-rules/index.ts";
rules["no-foo"].create({});`,
    { env: { USAGE_METER_SPOOL: spool } },
  );

  expect(finished.code).toBe(SUCCESS);

  const files = yield* fs.readDirectory(spool).pipe(Effect.orElseSucceed((): string[] => []));
  const read = (file: string): Effect.Effect<string, PlatformError.PlatformError> =>
    fs.readFileString(path.join(spool, file));
  const texts = yield* Effect.forEach(files, read, { concurrency: 1 });
  return pipe(texts, Arr.flatMap(talliesIn));
});

layer(nodeServices)("run-effect-main: a CLI reports a failure in one line", (it) => {
  it.effect("runMain prints the tool name and the message and exits with 1", () =>
    Effect.gen(function* correct() {
      const { read, missing } = yield* notesCli(NOTES_ENTRY_RUN_MAIN);

      expect(read).toStrictEqual({ code: SUCCESS, stdout: "3\n", stderr: "" });
      expect(missing).toStrictEqual({
        code: FAILURE,
        stdout: "",
        stderr: "notes: cannot read missing.txt\n",
      });
    }).pipe(Effect.scoped),
  );

  it.effect("NodeRuntime.runMain with NodeServices prints a stack trace instead", () =>
    Effect.gen(function* wrong() {
      const { missing } = yield* notesCli(NOTES_ENTRY_NODE_RUNTIME);

      expect(missing.stderr).not.toBe("notes: cannot read missing.txt\n");
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("write-hook-scripts: a PreToolUse hook blocks a command", (it) => {
  it.effect("runHook exits with 2 and gives Claude Code the reason on stderr", () =>
    Effect.gen(function* correct() {
      const { blocked, allowed } = yield* guardHook(GUARD_ENTRY_RUN_HOOK);

      expect(blocked).toStrictEqual({
        code: BLOCKING,
        stdout: "",
        stderr: "Use vp instead of npm.\n",
      });
      expect(allowed).toStrictEqual({ code: SUCCESS, stdout: "", stderr: "" });
    }).pipe(Effect.scoped),
  );

  it.effect("runMain exits with 2 but loses the reason", () =>
    Effect.gen(function* wrong() {
      const { blocked } = yield* guardHook(GUARD_ENTRY_RUN_MAIN);

      expect(blocked.code).toBe(BLOCKING);
      expect(blocked.stderr).not.toBe("Use vp instead of npm.\n");
    }).pipe(Effect.scoped),
  );
});

describe("embed-text-locally: the closest note to a question", () => {
  layer(nodeServices, { excludeTestServices: true })("search", (it) => {
    it.effect("prefixes the query and the notes and stays within the batch limit", () =>
      Effect.gen(function* correct() {
        const { result, query, documents } = yield* closestNote(SEARCH_PREFIXED);

        expect(result).toStrictEqual({ note: "bbbb" });
        expect(query).toBe(QUERY_TEXT);
        expect(documents).toContain("title: none | text: bbbb");
        expect(
          pipe(
            documents,
            Arr.every((text) => Str.startsWith("title: ")(String(text))),
          ),
        ).toBe(true);
      }).pipe(Effect.scoped),
    );

    it.effect("plain texts reach the model without the prefixes", () =>
      Effect.gen(function* wrong() {
        const { query } = yield* closestNote(SEARCH_UNPREFIXED);

        expect(query).not.toBe(QUERY_TEXT);
      }).pipe(Effect.scoped),
    );

    it.effect("one batch of every text is refused", () =>
      Effect.gen(function* wrong() {
        const { result } = yield* closestNote(SEARCH_ONE_BATCH);

        expect(result).not.toStrictEqual({ note: "bbbb" });
      }).pipe(Effect.scoped),
    );
  });
});

layer(nodeServices)("write-actions-steps: a step reads a pull request", (it) => {
  it.effect("a path below the repository reaches the API and the outputs are written", () =>
    Effect.gen(function* correct() {
      const { result, outputs } = yield* pullRequestStep(STEP_REPOSITORY_PATH);

      expect(result).toStrictEqual({
        requests: [
          {
            url: "https://api.github.com/repos/octo/app/pulls/7",
            authorization: "Bearer token-for-test",
          },
        ],
        succeeded: true,
      });
      expect(outputs).toBe("title=Fix login\ndraft=false\n");
    }).pipe(Effect.scoped),
  );

  it.effect("a path that repeats repos/<owner>/<repo> misses the pull request", () =>
    Effect.gen(function* wrong() {
      const { result, outputs } = yield* pullRequestStep(STEP_FULL_PATH);

      expect(result).toMatchObject({ succeeded: false });
      expect(outputs).toBe("");
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("run-commands: a non-zero exit is an answer", (it) => {
  it.effect("finished reports the exit code and the output without failing", () =>
    Effect.gen(function* correct() {
      const result = yield* lintFindings(FINDINGS_FINISHED);

      expect(result).toStrictEqual({
        dirty: { found: { clean: false, report: "a.ts:1 unused variable" } },
        clean: { found: { clean: true, report: "" } },
      });
    }).pipe(Effect.scoped),
  );

  it.effect("outputOf fails with CommandFailed when the command finds problems", () =>
    Effect.gen(function* wrong() {
      const result = yield* lintFindings(FINDINGS_OUTPUT_OF);

      expect(result).toMatchObject({ dirty: { failed: "CommandFailed" } });
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("edit-package-manifests: add a script", (it) => {
  it.effect("updatePackageJson with the merged scripts keeps the rest of the file", () =>
    Effect.gen(function* correct() {
      const manifest = yield* addScript(ADD_SCRIPT_MERGED);

      expect(manifest).toStrictEqual({
        name: "app",
        type: "module",
        scripts: { build: "vp pack", test: "vp test run" },
      });
    }).pipe(Effect.scoped),
  );

  it.effect("writing back what readPackageJson returned drops the fields it does not know", () =>
    Effect.gen(function* wrong() {
      const manifest = yield* addScript(ADD_SCRIPT_REWRITTEN);

      expect(manifest).not.toHaveProperty("type");
    }).pipe(Effect.scoped),
  );

  it.effect("updatePackageJson replaces a whole top-level field", () =>
    Effect.gen(function* wrong() {
      const manifest = yield* addScript(ADD_SCRIPT_REPLACED);

      expect(manifest).toMatchObject({ scripts: { test: "vp test run" } });
      expect(manifest).not.toMatchObject({ scripts: { build: "vp pack" } });
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("generate-rust-types: a message type shared with Rust", (it) => {
  it.effect("identified schemas are written and then pass the check", () =>
    Effect.gen(function* correct() {
      const { result, rust } = yield* syncProtocol(PROTOCOL_IDENTIFIED);

      expect(result).toStrictEqual({ written: "passed", checked: "passed" });
      expect(rust).toContain("pub struct Author {");
      expect(rust).toContain("    pub author: Author,");
      expect(rust).toContain("    pub sent_at: i64,");
      expect(rust).toContain("pub enum Kind {");
    }).pipe(Effect.scoped),
  );

  it.effect("a nested struct without an identifier is refused", () =>
    Effect.gen(function* wrong() {
      const { result, rust } = yield* syncProtocol(PROTOCOL_INLINE);

      expect(result).toMatchObject({ written: "UnsupportedSchema" });
      expect(result).not.toMatchObject({ checked: "passed" });
      expect(rust).toBe("");
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("import-custom-format: .kv files as modules", (it) => {
  it.effect("names become valid string literals mapped to their source", () =>
    Effect.gen(function* correct() {
      const { result, written } = yield* kvFiles(KV_NAME_LITERAL);

      expect(result).toMatchObject({
        values: { 'say"hi': "hello", plain: "two" },
        diagnostics: [{ messageText: "expected key=value", start: 5, length: 6 }],
      });
      expect(literalsIn(written)).toStrictEqual(
        Option.some([
          ['say"hi', "hello"],
          ["plain", "two"],
        ]),
      );
    }).pipe(Effect.scoped),
  );

  it.effect("quoting a verbatim span breaks on a quote in the name", () =>
    Effect.gen(function* wrong() {
      const { written } = yield* kvFiles(KV_QUOTED_VERBATIM);

      expect(Option.isNone(literalsIn(written))).toBe(true);
    }).pipe(Effect.scoped),
  );
});

layer(nodeServices)("count-export-usage: a rule plugin counts its rules", (it) => {
  it.effect("the module URL names the library from its package.json", () =>
    Effect.gen(function* correct() {
      const tallies = yield* meteredRules(METERED_RULES_MODULE_URL);

      expect(tallies).toStrictEqual([
        { library: "my-rules", version: "1.2.0", kind: "rule", name: "no-foo", calls: 1 },
        { library: "my-rules", version: "1.2.0", kind: "rule", name: "no-bar", calls: 0 },
      ]);
    }).pipe(Effect.scoped),
  );

  it.effect("a package name in place of the module URL records nothing", () =>
    Effect.gen(function* wrong() {
      const tallies = yield* meteredRules(METERED_RULES_PACKAGE_NAME);

      expect(tallies).toStrictEqual([]);
    }).pipe(Effect.scoped),
  );
});
