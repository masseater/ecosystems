import { Array as Arr, Schema, String as Str, pipe } from "effect";

import { FAMILY, casesOf } from "#/bench/index.ts";
import type { Tool } from "#/bench/index.ts";
import { containing, fromJson, indexKeys, keyOf, matching } from "#/findings.ts";

/** @hime5 lint-bench.workflows.offline */
const OFFLINE = "env -u GH_TOKEN -u GITHUB_TOKEN";

/** @hime5 lint-bench.workflows.split */
const SPLIT = "\u0000";

/** @hime5 lint-bench.workflows.all-files */
const ALL_FILES =
  "Workflows, action.yml files and the Dependabot config, offline, recommended or default rules";

/** @hime5 lint-bench.workflows.actionlint-finding-schema */
const ActionlintFinding = Schema.Struct({
  filepath: Schema.String,
  line: Schema.Finite,
  kind: Schema.String,
});

/** @hime5 lint-bench.workflows.actionlint-schema */
const Actionlint = Schema.Array(ActionlintFinding);

/** @hime5 lint-bench.workflows.zizmor-key-schema */
const ZizmorKey = Schema.Struct({ Local: Schema.Struct({ verbatim_path: Schema.String }) });

/** @hime5 lint-bench.workflows.zizmor-point-schema */
const ZizmorPoint = Schema.Struct({ start_point: Schema.Struct({ row: Schema.Finite }) });

/** @hime5 lint-bench.workflows.zizmor-location-schema */
const ZizmorLocation = Schema.Struct({
  symbolic: Schema.Struct({ kind: Schema.String, key: ZizmorKey }),
  concrete: Schema.Struct({ location: ZizmorPoint }),
});

/** @hime5 lint-bench.workflows.zizmor-finding-schema */
const ZizmorFinding = Schema.Struct({
  ident: Schema.String,
  locations: Schema.Array(ZizmorLocation),
});

/** @hime5 lint-bench.workflows.zizmor-schema */
const Zizmor = Schema.Array(ZizmorFinding);

/** @hime5 lint-bench.workflows.poutine-schema */
const Poutine = Schema.Struct({ findings: Schema.Array(Schema.Unknown) });

/** @hime5 lint-bench.workflows.sisakulint-schema */
const Sisakulint = Schema.Array(Schema.Unknown);

/** @hime5 lint-bench.workflows.primary */
const PRIMARY = "Primary";

/** @hime5 lint-bench.workflows.line-of-row */
const LINE_OF_ROW = 1;

const actionlintKeys = fromJson(Schema.decodeUnknownOption(Actionlint))(
  Arr.map((found) =>
    keyOf({ path: found.filepath, line: found.line, rule: `actionlint/${found.kind}` }),
  ),
);

const zizmorKey =
  (found: typeof ZizmorFinding.Type) =>
  (location: typeof ZizmorLocation.Type): string =>
    keyOf({
      path: location.symbolic.key.Local.verbatim_path,
      line: location.concrete.location.start_point.row + LINE_OF_ROW,
      rule: `zizmor/${found.ident}`,
    });

const primaryKey = (found: typeof ZizmorFinding.Type): readonly string[] =>
  pipe(
    found.locations,
    Arr.filter((location) => location.symbolic.kind === PRIMARY),
    Arr.take(LINE_OF_ROW),
    Arr.map(zizmorKey(found)),
  );

const zizmorKeys = fromJson(Schema.decodeUnknownOption(Zizmor))(Arr.flatMap(primaryKey));

const bothKeys = (text: string): readonly string[] =>
  pipe(Str.split(text, SPLIT), ([first, second]) => [
    ...actionlintKeys(first),
    ...zizmorKeys(second ?? ""),
  ]);

const poutineKeys = fromJson(Schema.decodeUnknownOption(Poutine))((report) =>
  indexKeys(report.findings),
);

const sisakulintKeys = fromJson(Schema.decodeUnknownOption(Sisakulint))(indexKeys);

/** @hime5 lint-bench.workflows.actionlint */
const ACTIONLINT = "actionlint -format '{{json .}}'";

/** @hime5 lint-bench.workflows.fu4-files */
const FU4_FILES =
  "git ls-files -z -- '.github/workflows/*.yml' '.github/workflows/*.yaml' ':(glob)**/action.yml' ':(glob)**/action.yaml' '.github/dependabot.yml' '.github/dependabot.yaml' ':(exclude,attr:linguist-vendored)' ':(exclude,attr:linguist-generated)'";

/** @hime5 lint-bench.workflows.zizmor */
const ZIZMOR = `${FU4_FILES} | xargs -0 ${OFFLINE} zizmor --offline --format json`;

export const fu4Config = (presets: string): string =>
  `import { recommended } from "${presets}";\nexport default { fu4: recommended() };\n`;

/** @hime5 lint-bench.workflows.tools */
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

/** @hime5 lint-bench.workflows.cases */
export const workflowCases = casesOf(FAMILY.workflows)(TOOLS);
