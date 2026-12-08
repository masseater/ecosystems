import { Array as Arr, Option, Record as Rec, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import type { Audit, AuditContext, Drafts } from "#/presets/audit-workflows/audit.ts";
import { SEVERITY } from "#/presets/audit-workflows/finding-model.ts";
import { atPath, confidence, finding, severity } from "#/presets/audit-workflows/finding.ts";
import { annotated, primary, withKeys } from "#/presets/audit-workflows/location.ts";
import { dialectOf, maskedTreeOf, originalOf, treeOf } from "#/presets/audit-workflows/script.ts";
import type { Dialect, ScriptParser } from "#/presets/audit-workflows/script.ts";
import type { StepView } from "#/presets/audit-workflows/step.ts";
import { hasEvent } from "#/presets/audit-workflows/workflow.ts";
import {
  descendantsOfType,
  fieldOf,
  fieldTextOf,
  fieldsOf,
  isType,
  namedOfType,
  ofType,
} from "#/presets/syntax/index.ts";

/** @hime5 fu4.github-env.meta Identifier and summary of the audit that flags run steps writing to GITHUB_ENV or GITHUB_PATH. */
const meta = { ident: "github-env", desc: "dangerous use of environment file" } as const;

/** @hime5 fu4.github-env.bash-destination Bash variable names of the environment files that change later steps' environment or PATH. */
const BASH_DESTINATION = /^(?:GITHUB_ENV|GITHUB_PATH)$/u;

/** @hime5 fu4.github-env.pwsh-destination PowerShell spellings of the environment files that change later steps' environment or PATH. */
const PWSH_DESTINATION = /ENV:GITHUB_ENV|ENV:GITHUB_PATH/iu;

/** @hime5 fu4.github-env.pwsh-writer PowerShell cmdlets that write to a file. */
const PWSH_WRITER = /out-file|add-content|set-content|tee-object/iu;

/** @hime5 fu4.github-env.tee Command name that copies its input into a file. */
const TEE = /tee/u;

/** @hime5 fu4.github-env.cmd-write Windows cmd redirection into an environment file, capturing which file. */
const CMD_WRITE = /^.+\s*>>?\s*"?%(?<destination>GITHUB_ENV|GITHUB_PATH)%"?.*$/gimu;

/** @hime5 fu4.github-env.echoes Commands that print their arguments, safe to redirect when every argument is static. */
const ECHOES = new Set(["echo", "printf"]);

const matching =
  (pattern: RegExp) =>
  (nodes: readonly SyntaxNode[]): readonly SyntaxNode[] =>
    pipe(
      nodes,
      Arr.filter((node) => pattern.test(node.text)),
    );

const bashTargets = (node: SyntaxNode): readonly SyntaxNode[] => {
  if (node.type === "string") {
    return pipe(node.namedChildren, Arr.flatMap(namedOfType("variable_name")));
  }
  if (isType("expansion", "simple_expansion")(node)) {
    return namedOfType("variable_name")(node);
  }
  return [];
};

const bashDestinations = (nodes: readonly SyntaxNode[]): readonly SyntaxNode[] =>
  matching(BASH_DESTINATION)(pipe(nodes, Arr.flatMap(bashTargets)));

/** @hime5 fu4.github-env.single-child Child count of a quoted argument made of one literal piece, which counts as static. */
const SINGLE = 1;

/** @hime5 fu4.github-env.next Offset from a command to the redirections that follow it in the same statement. */
const NEXT = 1;

/** @hime5 fu4.github-env.runner-variables Runner-provided variables whose expansion inside an echoed path is considered not attacker-controlled. */
const RUNNER_VARIABLES = new Set([
  "GITHUB_WORKSPACE",
  "GITHUB_ACTION_PATH",
  "RUNNER_TEMP",
  "RUNNER_TOOL_CACHE",
  "HOME",
]);

const isRunnerExpansion = (node: SyntaxNode): boolean =>
  node.type === "simple_expansion" &&
  pipe(
    namedOfType("variable_name")(node),
    Arr.every((name) => RUNNER_VARIABLES.has(name.text)),
  );

const isRunnerPath = (arg: SyntaxNode): boolean =>
  arg.type === "string" &&
  pipe(
    arg.namedChildren,
    Arr.every((child) => isType("string_content")(child) || isRunnerExpansion(child)),
  );

const isSafeArg = (arg: SyntaxNode): boolean =>
  isType("word", "raw_string")(arg) ||
  (arg.namedChildren.length === SINGLE &&
    pipe(arg.namedChildren, Arr.every(isType("string_content")))) ||
  isRunnerPath(arg);

const isStaticEcho = (command: SyntaxNode): boolean =>
  Option.exists(fieldTextOf("name")(command), (name) => ECHOES.has(name)) &&
  pipe(
    fieldsOf("argument")(command),
    Arr.filter((arg) => arg.named),
    Arr.every(isSafeArg),
  );

const isFlaggedCommand = (command: SyntaxNode): boolean =>
  command.type === "command" &&
  fieldOf("name")(command).pipe(ofType("command_name"), Option.isSome) &&
  !isStaticEcho(command);

const bashRedirects = (statement: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    statement.namedChildren,
    Arr.flatMap((command, index) => {
      if (!isFlaggedCommand(command)) {
        return [];
      }
      return pipe(
        Arr.drop(statement.namedChildren, index + NEXT),
        Arr.filter(isType("file_redirect")),
        Arr.flatMap((redirect) => bashDestinations(redirect.namedChildren)),
      );
    }),
  );

const namedMatching =
  (pattern: RegExp) =>
  (command: SyntaxNode): boolean =>
    command.type === "command" &&
    fieldOf("name")(command).pipe(
      ofType("command_name"),
      Option.exists((name) => pattern.test(name.text)),
    );

const bashTees = (pipeline: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    namedOfType("command")(pipeline),
    Arr.filter(namedMatching(TEE)),
    Arr.flatMap((command) => bashDestinations(fieldsOf("argument")(command))),
  );

const pwshVariables = (node: SyntaxNode): readonly SyntaxNode[] => {
  if (node.type === "expandable_string") {
    return namedOfType("variable")(node);
  }
  return Arr.filter([node], isType("variable"));
};

const pwshArgument = (argument: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    argument.namedChildren,
    Arr.flatMap((child) => {
      if (child.type === "array_literal_expression") {
        return Arr.flatMap(namedOfType("command_argument")(child), (inner) =>
          pipe(inner.namedChildren, Arr.flatMap(pwshVariables)),
        );
      }
      return pwshVariables(child);
    }),
  );

const pwshRedirects = (redirection: SyntaxNode): readonly SyntaxNode[] => {
  if (fieldOf("operator")(redirection).pipe(ofType("file_redirection_operator"), Option.isNone)) {
    return [];
  }
  return pipe(
    ofType("command_argument")(fieldOf("destination")(redirection)),
    Option.toArray,
    Arr.flatMap((destination) => pipe(destination.namedChildren, Arr.flatMap(pwshVariables))),
    matching(PWSH_DESTINATION),
  );
};

const pwshParameterArgument = (child: SyntaxNode): readonly SyntaxNode[] => {
  if (child.type === "command_argument") {
    return [child];
  }
  if (child.type === "command_parameter") {
    return fieldOf("value")(child).pipe(ofType("command_argument"), Option.toArray);
  }
  return [];
};

const pwshArguments = (command: SyntaxNode): readonly SyntaxNode[] =>
  pipe(command.namedChildren, Arr.flatMap(pwshParameterArgument), Arr.flatMap(pwshArgument));

const pwshWriters = (pipeline: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    fieldsOf("elements")(pipeline),
    Arr.filter(namedMatching(PWSH_WRITER)),
    Arr.flatMap((command) => matching(PWSH_DESTINATION)(pwshArguments(command))),
  );

const bashWrites = (root: SyntaxNode): readonly SyntaxNode[] => [
  ...Arr.flatMap(descendantsOfType("redirected_statement")(root), bashRedirects),
  ...Arr.flatMap(descendantsOfType("pipeline")(root), bashTees),
];

const pwshWrites = (root: SyntaxNode): readonly SyntaxNode[] => [
  ...Arr.flatMap(descendantsOfType("redirection")(root), pwshRedirects),
  ...Arr.flatMap(descendantsOfType("pipeline")(root), pwshWriters),
];

const cmdWrites = (run: string): readonly string[] =>
  Arr.flatMap([...Str.matchAll(CMD_WRITE)(run)], (match) =>
    pipe(
      Option.fromNullishOr(match.groups),
      Option.flatMap(Rec.get("destination")),
      Option.toArray,
    ),
  );

/** @hime5 fu4.github-env.tree-writes Per shell dialect, how to parse a script and find its environment file writes. */
const TREE_WRITES = {
  bash: { tree: treeOf, writes: bashWrites },
  pwsh: { tree: maskedTreeOf, writes: pwshWrites },
} as const;

export const environmentWrites =
  (parse: ScriptParser) =>
  (dialect: Dialect, run: string): readonly string[] => {
    if (dialect === "cmd") {
      return cmdWrites(run);
    }
    const { tree, writes } = TREE_WRITES[dialect];
    return pipe(
      Option.toArray(tree(parse)(dialect, run)),
      Arr.flatMap(writes),
      Arr.map(originalOf(run)),
    );
  };

const check = (step: StepView, context: AuditContext): Drafts => {
  const { body } = step;
  if (body.type !== "run") {
    return [];
  }
  return pipe(
    Option.toArray(dialectOf(step)),
    Arr.flatMap((dialect) => environmentWrites(context.parseScript)(dialect, body.run)),
    Arr.map((destination) =>
      pipe(
        finding(meta),
        severity(SEVERITY.high),
        confidence(SEVERITY.low),
        atPath(
          step.location,
          primary,
          withKeys("run"),
          annotated(`write to ${destination} may allow code execution`),
        ),
      ),
    ),
  );
};

const hasDangerousTrigger = (step: StepView): boolean =>
  Option.exists(
    step.job,
    (job) =>
      hasEvent(job.workflow)("workflow_run") || hasEvent(job.workflow)("pull_request_target"),
  );

/** @hime5 fu4.github-env.audit Audit reporting environment file writes that could let untrusted input run code in later steps. */
export const githubEnv: Audit = {
  ...meta,
  step: (step, context) => {
    if (!hasDangerousTrigger(step)) {
      return [];
    }
    return check(step, context);
  },
  compositeStep: check,
};
