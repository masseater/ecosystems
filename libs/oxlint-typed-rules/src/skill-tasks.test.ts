import { layer as nodeServicesLayer } from "@effect/platform-node/NodeServices";
import { layer } from "@effect/vitest";
import { toJson } from "@r_masseater/node-repo/text";
import {
  Array as Arr,
  Boolean as Bool,
  Config,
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
import type { PlatformError, Scope } from "effect";
import { ChildProcess } from "effect/process";
import type { ChildProcessSpawner } from "effect/process";
import { expect } from "vite-plus/test";

import {
  ADD_PORTED_RULES_EXPECTED,
  ADD_PORTED_RULES_PROJECT,
  ADD_PORTED_RULES_SOLUTIONS,
  ADD_PORTED_RULES_TASK,
  WRITE_TYPED_RULE_EXPECTED,
  WRITE_TYPED_RULE_PROJECT,
  WRITE_TYPED_RULE_SOLUTIONS,
  WRITE_TYPED_RULE_TASK,
} from "./skill-tasks.test.fixture.ts";

const taggedError = Schema.TaggedError;

class GradeError extends taggedError<GradeError, { readonly brand: unique symbol }>()(
  "GradeError",
  { message: Schema.String },
) {}

/** @hime5 oxlint-typed-rules.test.skill-tasks.timeout */
const TIMEOUT = 120_000;

/** @hime5 oxlint-typed-rules.test.skill-tasks.sequential */
const SEQUENTIAL = { concurrency: 1, discard: true } as const;

/** @hime5 oxlint-typed-rules.test.skill-tasks.package-name */
const PACKAGE_NAME = "@r_masseater/oxlint-typed-rules";

/** @hime5 oxlint-typed-rules.test.skill-tasks.plugin-failure */
const PLUGIN_FAILURE = "Error running JS plugin";

/** @hime5 oxlint-typed-rules.test.skill-tasks.config-file */
const CONFIG_FILE = ".oxlintrc.json";

/** @hime5 oxlint-typed-rules.test.skill-tasks.load-lint */
const LOAD_LINT =
  "const { lint } = await import(process.argv[1]); process.stdout.write(JSON.stringify(lint));";

/** @hime5 oxlint-typed-rules.test.skill-tasks.serialize-config */
const SERIALIZE_CONFIG = {
  jsPlugins: ["./lint/serialize.ts"],
  rules: { "serialize/no-stringify-collection": "error" },
};

/** @hime5 oxlint-typed-rules.test.skill-tasks.services */
type Services = ChildProcessSpawner.ChildProcessSpawner | FileSystem.FileSystem | Path.Path;

/** @hime5 oxlint-typed-rules.test.skill-tasks.published-manifest */
const PublishedManifest = Schema.Struct({
  name: Schema.String,
  publishConfig: Schema.Struct({ exports: Schema.Record(Schema.String, Schema.String) }),
});

/** @hime5 oxlint-typed-rules.test.skill-tasks.label */
const Label = Schema.Struct({ span: Schema.Struct({ line: Schema.Finite }) });

/** @hime5 oxlint-typed-rules.test.skill-tasks.diagnostic */
const OxlintDiagnostic = Schema.Struct({
  message: Schema.String,
  code: Schema.optional(Schema.String),
  filename: Schema.String,
  labels: Schema.Array(Label),
});

type Diagnostic = typeof OxlintDiagnostic.Type;

/** @hime5 oxlint-typed-rules.test.skill-tasks.oxlint-report */
const OxlintReport = Schema.Struct({ diagnostics: Schema.Array(OxlintDiagnostic) });

const decodeManifest = Schema.decodeUnknownEffect(Schema.fromJsonString(PublishedManifest));

const decodeReport = Schema.decodeUnknownEffect(Schema.fromJsonString(OxlintReport));

const failed = (message: string): GradeError => GradeError.make({ message });

const failedWith =
  (message: string) =>
  (cause: unknown): GradeError =>
    failed(`${message}: ${String(cause)}`);

const messageOf = <Requirements>(
  graded: Effect.Effect<void, GradeError, Requirements>,
): Effect.Effect<string, never, Requirements> =>
  graded.pipe(
    Effect.as("the wrong solution passed"),
    Effect.catchTag("GradeError", ({ message }) => Effect.succeed(message)),
  );

const textOf = <Err, Req>(
  stream: Stream.Stream<Uint8Array, Err, Req>,
): Effect.Effect<string, Err, Req> => stream.pipe(Stream.decodeText(), Stream.mkString);

const run = (
  command: string,
  args: readonly string[],
  cwd: string,
): Effect.Effect<string, PlatformError.PlatformError, ChildProcessSpawner.ChildProcessSpawner> =>
  Effect.scoped(
    Effect.gen(function* runCommand() {
      const handle = yield* ChildProcess.make(command, args, { cwd, stdin: "ignore" });
      const [stdout, stderr] = yield* Effect.all(
        [textOf(handle.stdout), textOf(handle.stderr), handle.exitCode],
        { concurrency: "unbounded" },
      );
      return `${stdout}${stderr}`;
    }),
  );

/** @hime5 oxlint-typed-rules.test.skill-tasks.package-directory */
const packageDirectory = Effect.gen(function* packageRoot() {
  const path = yield* Path.Path;
  return path.resolve(import.meta.dirname, "..");
});

/** @hime5 oxlint-typed-rules.test.skill-tasks.oxlint-bin */
const oxlintBin = Effect.gen(function* findOxlint() {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const root = yield* packageDirectory;
  const vitePlus = yield* fs.realPath(path.join(root, "node_modules", "vite-plus"));
  return path.join(path.dirname(vitePlus), "oxlint", "bin", "oxlint");
});

const installPublishedPackage = (
  project: string,
): Effect.Effect<void, PlatformError.PlatformError | Schema.SchemaError, Services> =>
  Effect.gen(function* install() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const root = yield* packageDirectory;
    const manifest = yield* fs
      .readFileString(path.join(root, "package.json"))
      .pipe(Effect.flatMap(decodeManifest));
    const installed = path.join(project, "node_modules", PACKAGE_NAME);
    yield* fs.makeDirectory(installed, { recursive: true });
    const installedManifest = toJson({
      name: manifest.name,
      type: "module",
      exports: manifest.publishConfig.exports,
    });
    yield* fs.writeFileString(path.join(installed, "package.json"), installedManifest);
    yield* fs.symlink(path.join(root, "dist"), path.join(installed, "dist"));
  });

const writeProject = (
  files: Readonly<Record<string, string>>,
): Effect.Effect<string, GradeError, Services | Scope.Scope> =>
  Effect.gen(function* writeFiles() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const project = yield* fs.makeTempDirectoryScoped({ prefix: "oxlint-typed-rules-skill-" });
    yield* Effect.forEach(
      Rec.toEntries(files),
      ([name, text]) =>
        Effect.gen(function* writeFile() {
          const file = path.join(project, name);
          yield* fs.makeDirectory(path.dirname(file), { recursive: true });
          yield* fs.writeFileString(file, text);
        }),
      SEQUENTIAL,
    );
    yield* installPublishedPackage(project);
    return project;
  }).pipe(Effect.mapError(failedWith("could not write the project")));

const placeOf = (diagnostic: Diagnostic): string =>
  pipe(
    Arr.head(diagnostic.labels),
    Option.map(({ span }) => span.line),
    Option.match({
      onNone: () => `${diagnostic.filename} ${diagnostic.code ?? ""}`,
      onSome: (line) => `${diagnostic.filename}:${String(line)} ${diagnostic.code ?? ""}`,
    }),
  );

const watchedBy =
  (plugins: readonly string[]) =>
  (diagnostic: Diagnostic): boolean =>
    pipe(
      plugins,
      Arr.some((plugin) => Str.startsWith(`${plugin}(`)(diagnostic.code ?? "")),
    );

const failureLines = (diagnostics: readonly Diagnostic[]): string =>
  pipe(
    diagnostics,
    Arr.filter(({ message }) => Str.startsWith(PLUGIN_FAILURE)(message)),
    Arr.map(({ message }) =>
      pipe(
        Str.split(message, "\n"),
        Arr.findFirst(Str.includes("Error:")),
        Option.getOrElse(() => message),
      ),
    ),
    Arr.dedupe,
    Arr.join("; "),
  );

const lintedPlaces = (
  project: string,
  plugins: readonly string[],
): Effect.Effect<readonly string[], GradeError, Services> =>
  Effect.gen(function* lint() {
    const bin = yield* oxlintBin.pipe(Effect.mapError(failedWith("oxlint is missing")));
    const output = yield* run(bin, ["-c", CONFIG_FILE, "--format", "json", "src"], project).pipe(
      Effect.mapError(failedWith("oxlint did not run")),
    );
    const report = yield* decodeReport(output).pipe(
      Effect.mapError(() => failed(`oxlint did not lint: ${Str.trim(output)}`)),
    );
    const failures = failureLines(report.diagnostics);
    if (Str.isNonEmpty(failures)) {
      return yield* failed(`the plugin failed: ${failures}`);
    }
    return pipe(report.diagnostics, Arr.filter(watchedBy(plugins)), Arr.map(placeOf), Arr.dedupe);
  });

const sameMembers = (left: readonly string[], right: readonly string[]): boolean =>
  Arr.isReadonlyArrayEmpty(Arr.difference(left, right)) &&
  Arr.isReadonlyArrayEmpty(Arr.difference(right, left));

const expectPlaces = (
  places: readonly string[],
  expected: readonly string[],
): Effect.Effect<void, GradeError> =>
  Bool.match(sameMembers(places, expected), {
    onTrue: () => Effect.void,
    onFalse: () =>
      Effect.fail(
        failed(`expected [${Arr.join(expected, ", ")}], got [${Arr.join(places, ", ")}]`),
      ),
  });

const writeConfig = (
  project: string,
  config: string,
): Effect.Effect<void, GradeError, FileSystem.FileSystem | Path.Path> =>
  Effect.gen(function* writeOxlintConfig() {
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    yield* fs.writeFileString(path.join(project, CONFIG_FILE), config);
  }).pipe(Effect.mapError(failedWith("could not write the oxlint config")));

const lintConfigOf = (project: string): Effect.Effect<string, GradeError, Services> =>
  Effect.gen(function* loadLint() {
    const path = yield* Path.Path;
    const url = yield* path
      .toFileUrl(path.join(project, "lint.config.ts"))
      .pipe(Effect.mapError(failedWith("lint.config.ts has no URL")));
    return yield* run("node", ["--input-type=module", "-e", LOAD_LINT, url.href], project).pipe(
      Effect.mapError(failedWith("lint.config.ts does not load")),
    );
  });

const gradeAddPortedRules = (solution: string): Effect.Effect<void, GradeError, Services> =>
  Effect.scoped(
    Effect.gen(function* gradePorted() {
      const project = yield* writeProject({
        ...ADD_PORTED_RULES_PROJECT,
        "lint.config.ts": solution,
      });
      const config = yield* lintConfigOf(project);
      yield* writeConfig(project, config);
      const places = yield* lintedPlaces(project, ["tanstack-start", "tanstack-query", "drizzle"]);
      yield* expectPlaces(places, ADD_PORTED_RULES_EXPECTED);
    }),
  );

const gradeWriteTypedRule = (solution: string): Effect.Effect<void, GradeError, Services> =>
  Effect.scoped(
    Effect.gen(function* gradeRule() {
      const project = yield* writeProject({
        ...WRITE_TYPED_RULE_PROJECT,
        "lint/serialize.ts": solution,
      });
      yield* writeConfig(project, toJson(SERIALIZE_CONFIG));
      const places = yield* lintedPlaces(project, ["serialize"]);
      yield* expectPlaces(places, WRITE_TYPED_RULE_EXPECTED);
    }),
  );

const candidateText = (
  variable: string,
): Effect.Effect<Option.Option<string>, GradeError, FileSystem.FileSystem> =>
  Config.option(Config.String(variable)).pipe(
    Effect.orElseSucceed(() => Option.none<string>()),
    Effect.flatMap(
      Option.match({
        onNone: () => Effect.succeedNone,
        onSome: (file) =>
          Effect.gen(function* readCandidate() {
            const fs = yield* FileSystem.FileSystem;
            const text = yield* fs.readFileString(file);
            return Option.some(text);
          }).pipe(Effect.mapError(failedWith(`could not read ${file}`))),
      }),
    ),
  );

const gradeCandidate = (
  variable: string,
  grade: (solution: string) => Effect.Effect<void, GradeError, Services>,
): Effect.Effect<void, GradeError, Services> =>
  candidateText(variable).pipe(
    Effect.flatMap(Option.match({ onNone: () => Effect.void, onSome: grade })),
  );

layer(nodeServicesLayer)("skill task: add-ported-rules", (it) => {
  it.effect(
    "states the task",
    () =>
      Effect.sync(() => {
        expect(ADD_PORTED_RULES_TASK).toContain("renderServerComponent");
      }),
    TIMEOUT,
  );

  it.effect(
    "accepts the plugins with drizzleObjectName",
    () => gradeAddPortedRules(ADD_PORTED_RULES_SOLUTIONS.correct),
    TIMEOUT,
  );

  it.effect(
    "grades the module in OXLINT_TYPED_RULES_PORTED_CANDIDATE",
    () => gradeCandidate("OXLINT_TYPED_RULES_PORTED_CANDIDATE", gradeAddPortedRules),
    TIMEOUT,
  );
});

layer(nodeServicesLayer)("skill task: add-ported-rules, rejected solutions", (it) => {
  it.effect(
    "rejects the drizzle config without drizzleObjectName",
    () =>
      Effect.gen(function* drizzleConfig() {
        const message = yield* messageOf(
          gradeAddPortedRules(ADD_PORTED_RULES_SOLUTIONS.drizzleConfig),
        );

        expect(message).toContain("src/db.ts:11 drizzle(enforce-delete-with-where)");
      }),
    TIMEOUT,
  );

  it.effect(
    "rejects a renamed plugin",
    () =>
      Effect.gen(function* renamedPlugin() {
        const message = yield* messageOf(
          gradeAddPortedRules(ADD_PORTED_RULES_SOLUTIONS.renamedPlugin),
        );

        expect(message).toContain("Plugin 'tanstack-start' not found");
      }),
    TIMEOUT,
  );
});

layer(nodeServicesLayer)("skill task: write-typed-rule", (it) => {
  it.effect(
    "states the task",
    () =>
      Effect.sync(() => {
        expect(WRITE_TYPED_RULE_TASK).toContain("no-stringify-collection");
      }),
    TIMEOUT,
  );

  it.effect(
    "accepts the wrapped rule that reads union members",
    () => gradeWriteTypedRule(WRITE_TYPED_RULE_SOLUTIONS.correct),
    TIMEOUT,
  );

  it.effect(
    "grades the module in OXLINT_TYPED_RULES_RULE_CANDIDATE",
    () => gradeCandidate("OXLINT_TYPED_RULES_RULE_CANDIDATE", gradeWriteTypedRule),
    TIMEOUT,
  );
});

layer(nodeServicesLayer)("skill task: write-typed-rule, rejected solutions", (it) => {
  it.effect(
    "rejects a rule without withTypeInformation",
    () =>
      Effect.gen(function* unwrapped() {
        const message = yield* messageOf(gradeWriteTypedRule(WRITE_TYPED_RULE_SOLUTIONS.unwrapped));

        expect(message).toContain("services.getTypeAtLocation is not a function");
      }),
    TIMEOUT,
  );

  it.effect(
    "rejects a typescript type method on the compat type",
    () =>
      Effect.gen(function* legacyUnion() {
        const message = yield* messageOf(
          gradeWriteTypedRule(WRITE_TYPED_RULE_SOLUTIONS.legacyUnion),
        );

        expect(message).toContain("isUnionType is not a function");
      }),
    TIMEOUT,
  );

  it.effect(
    "rejects a rule that reads only the symbol of the whole type",
    () =>
      Effect.gen(function* symbolOnly() {
        const message = yield* messageOf(
          gradeWriteTypedRule(WRITE_TYPED_RULE_SOLUTIONS.symbolOnly),
        );

        expect(message).toBe(
          `expected [${Arr.join(WRITE_TYPED_RULE_EXPECTED, ", ")}], got [src/save.ts:8 serialize(no-stringify-collection), src/save.ts:9 serialize(no-stringify-collection)]`,
        );
      }),
    TIMEOUT,
  );
});
