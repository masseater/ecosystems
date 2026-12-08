import { Array as Arr, Schema, String as Str, pipe } from "effect";

import { FAMILY, casesOf } from "#/bench/index.ts";
import type { Tool } from "#/bench/index.ts";
import { containing, fromJson, indexKeys, keyOf, matching } from "#/findings.ts";

/**
 * Command prefix that drops GitHub tokens so workflow linters run without network lookups.
 * @hime5 lint-bench.workflows.offline
 */
const OFFLINE = "env -u GH_TOKEN -u GITHUB_TOKEN";

/**
 * NUL separator between the actionlint and zizmor output of the combined run.
 * @hime5 lint-bench.workflows.split
 */
const SPLIT = "\u0000";

/**
 * Scope label for tools that check workflows, action files and the Dependabot config offline with
 * default rules.
 * @hime5 lint-bench.workflows.all-files
 */
const ALL_FILES =
  "Workflows, action.yml files and the Dependabot config, offline, recommended or default rules";

/** One actionlint finding with its file, line and kind. */
const ActionlintFinding = Schema.Struct({
  filepath: Schema.String,
  line: Schema.Finite,
  kind: Schema.String,
});

/** JSON report of actionlint as a list of findings. */
const Actionlint = Schema.Array(ActionlintFinding);

/** Local file path part of a zizmor location key. */
const ZizmorKey = Schema.Struct({ Local: Schema.Struct({ verbatim_path: Schema.String }) });

/** Start row of a concrete zizmor location. */
const ZizmorPoint = Schema.Struct({ start_point: Schema.Struct({ row: Schema.Finite }) });

/** A zizmor location with its symbolic kind and file and its concrete position. */
const ZizmorLocation = Schema.Struct({
  symbolic: Schema.Struct({ kind: Schema.String, key: ZizmorKey }),
  concrete: Schema.Struct({ location: ZizmorPoint }),
});

/** One zizmor finding with its audit identifier and locations. */
const ZizmorFinding = Schema.Struct({
  ident: Schema.String,
  locations: Schema.Array(ZizmorLocation),
});

/** JSON report of zizmor as a list of findings. */
const Zizmor = Schema.Array(ZizmorFinding);

/** JSON report of poutine as far as the benchmark reads it. */
const Poutine = Schema.Struct({ findings: Schema.Array(Schema.Unknown) });

/** JSON report of sisakulint as a list of findings. */
const Sisakulint = Schema.Array(Schema.Unknown);

/**
 * Kind of the zizmor location that marks where a finding is reported.
 * @hime5 lint-bench.workflows.primary
 */
const PRIMARY = "Primary";

/**
 * Offset from zizmor's zero-based rows to one-based lines, also the number of primary locations
 * kept per finding.
 * @hime5 lint-bench.workflows.line-of-row
 */
const LINE_OF_ROW = 1;

/** Turns an actionlint report into finding keys of path, line and rule. */
const actionlintKeys = fromJson(Schema.decodeUnknownOption(Actionlint))(
  Arr.map((found) =>
    keyOf({ path: found.filepath, line: found.line, rule: `actionlint/${found.kind}` }),
  ),
);

/** Builds the finding key of one zizmor location. */
const zizmorKey =
  (found: typeof ZizmorFinding.Type) =>
  (location: typeof ZizmorLocation.Type): string =>
    keyOf({
      path: location.symbolic.key.Local.verbatim_path,
      line: location.concrete.location.start_point.row + LINE_OF_ROW,
      rule: `zizmor/${found.ident}`,
    });

/** Keys a zizmor finding at its first primary location only. */
const primaryKey = (found: typeof ZizmorFinding.Type): readonly string[] =>
  pipe(
    found.locations,
    Arr.filter((location) => location.symbolic.kind === PRIMARY),
    Arr.take(LINE_OF_ROW),
    Arr.map(zizmorKey(found)),
  );

/** Turns a zizmor report into finding keys. */
const zizmorKeys = fromJson(Schema.decodeUnknownOption(Zizmor))(Arr.flatMap(primaryKey));

/** Splits the combined actionlint and zizmor output and keys the findings of each. */
const bothKeys = (text: string): readonly string[] =>
  pipe(Str.split(text, SPLIT), ([first, second]) => [
    ...actionlintKeys(first),
    ...zizmorKeys(second ?? ""),
  ]);

/** Turns a poutine report into one finding key per finding. */
const poutineKeys = fromJson(Schema.decodeUnknownOption(Poutine))((report) =>
  indexKeys(report.findings),
);

/** Turns a sisakulint report into one finding key per finding. */
const sisakulintKeys = fromJson(Schema.decodeUnknownOption(Sisakulint))(indexKeys);

/**
 * actionlint command that prints findings as JSON.
 * @hime5 lint-bench.workflows.actionlint
 */
const ACTIONLINT = "actionlint -format '{{json .}}'";

/**
 * git command listing the workflow, action and Dependabot files fu4 checks, without vendored or
 * generated files.
 * @hime5 lint-bench.workflows.fu4-files
 */
const FU4_FILES =
  "git ls-files -z -- '.github/workflows/*.yml' '.github/workflows/*.yaml' ':(glob)**/action.yml' ':(glob)**/action.yaml' '.github/dependabot.yml' '.github/dependabot.yaml' ':(exclude,attr:linguist-vendored)' ':(exclude,attr:linguist-generated)'";

/**
 * zizmor command run offline on the same files fu4 checks, printing JSON.
 * @hime5 lint-bench.workflows.zizmor
 */
const ZIZMOR = `${FU4_FILES} | xargs -0 ${OFFLINE} zizmor --offline --format json`;

/** Vite config the benchmark writes so fu4 runs with the recommended presets. */
export const fu4Config = (presets: string): string =>
  `import { recommended } from "${presets}";\nexport default { fu4: recommended() };\n`;

/**
 * Workflow linters compared in the benchmark, fu4 against actionlint, zizmor, poutine, ghalint and
 * sisakulint, with how to run each and read its findings.
 * @hime5 lint-bench.workflows.tools
 */
const TOOLS: readonly Tool[] = [
  {
    tool: "fu4",
    version: "workspace, fu4-presets recommended()",
    own: true,
    scope: ALL_FILES,
    command: (context) => `${OFFLINE} node ${context.bins["fu4"] ?? ""}`,
    files: (context) => ({ "vite.config.mts": fu4Config(context.config["fu4-presets"] ?? "") }),
    findings: matching(/^(?<path>\S+?):(?<line>\d+):\d+: .* \[(?<rule>\S+)\]$/u),
    keys: "actions",
  },
  {
    tool: "actionlint + zizmor",
    version: "1.7.12 + 1.32.0",
    own: false,
    scope: ALL_FILES,
    command: () => `${ACTIONLINT}; printf '\\0'; ${ZIZMOR}`,
    findings: bothKeys,
    keys: "actions",
  },
  {
    tool: "actionlint",
    version: "1.7.12",
    own: false,
    scope: "Workflows only, with shellcheck",
    command: () => ACTIONLINT,
    findings: actionlintKeys,
  },
  {
    tool: "zizmor",
    version: "1.32.0",
    own: false,
    scope: "Workflows, action.yml files and the Dependabot config, offline, regular persona",
    command: () => ZIZMOR,
    findings: zizmorKeys,
  },
  {
    tool: "poutine",
    version: "1.1.6",
    own: false,
    scope: "Workflows and actions, default rules",
    command: () => "poutine analyze_local . --format json --quiet",
    findings: poutineKeys,
  },
  {
    tool: "ghalint",
    version: "1.6.0",
    own: false,
    scope: "Workflows and actions, default policies",
    command: () => "ghalint run 2>&1; ghalint run-action 2>&1",
    findings: containing("violates"),
  },
  {
    tool: "sisakulint",
    version: "0.3.8",
    own: false,
    scope: "Workflows, default rules",
    command: () => `${OFFLINE} sisakulint -format '{{json .}}'`,
    findings: sisakulintKeys,
  },
];

/**
 * Benchmark cases of the workflows family.
 * @hime5 lint-bench.workflows.cases
 */
export const workflowCases = casesOf(FAMILY.workflows)(TOOLS);
