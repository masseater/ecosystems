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

/**
 * Identifier and summary of the audit that flags run steps writing to GITHUB_ENV or GITHUB_PATH.
 * @hime5 fu4.github-env.meta
 */
const meta = { ident: "github-env", desc: "dangerous use of environment file" } as const;

/**
 * Bash variable names of the environment files that change later steps' environment or PATH.
 * @hime5 fu4.github-env.bash-destination
 */
const BASH_DESTINATION = /^(?:GITHUB_ENV|GITHUB_PATH)$/u;

/**
 * PowerShell spellings of the environment files that change later steps' environment or PATH.
 * @hime5 fu4.github-env.pwsh-destination
 */
const PWSH_DESTINATION = /ENV:GITHUB_ENV|ENV:GITHUB_PATH/iu;

/**
 * PowerShell cmdlets that write to a file.
 * @hime5 fu4.github-env.pwsh-writer
 */
const PWSH_WRITER = /out-file|add-content|set-content|tee-object/iu;

/**
 * Command name that copies its input into a file.
 * @hime5 fu4.github-env.tee
 */
const TEE = /tee/u;

/**
 * Windows cmd redirection into an environment file, capturing which file.
 * @hime5 fu4.github-env.cmd-write
 */
const CMD_WRITE = /^.+\s*>>?\s*"?%(?<destination>GITHUB_ENV|GITHUB_PATH)%"?.*$/gimu;

/**
 * Commands that print their arguments, safe to redirect when every argument is static.
 * @hime5 fu4.github-env.echoes
 */
const ECHOES = new Set(["echo", "printf"]);

/** Keeps the syntax nodes whose text fits a pattern. */
const matching =
  (pattern: RegExp) =>
  (nodes: readonly SyntaxNode[]): readonly SyntaxNode[] =>
    pipe(
      nodes,
      Arr.filter((node) => pattern.test(node.text)),
    );

/** Collects the variable names referenced in a Bash string or expansion. */
const bashTargets = (node: SyntaxNode): readonly SyntaxNode[] => {
  if (node.type === "string") {
    return pipe(node.namedChildren, Arr.flatMap(namedOfType("variable_name")));
  }
  if (isType("expansion", "simple_expansion")(node)) {
    return namedOfType("variable_name")(node);
  }
  return [];
};

/** Finds the environment file variables among the targets of Bash nodes. */
const bashDestinations = (nodes: readonly SyntaxNode[]): readonly SyntaxNode[] =>
  matching(BASH_DESTINATION)(pipe(nodes, Arr.flatMap(bashTargets)));

/**
 * Child count of a quoted argument made of one literal piece, which counts as static.
 * @hime5 fu4.github-env.single-child
 */
const SINGLE = 1;

/**
 * Offset from a command to the redirections that follow it in the same statement.
 * @hime5 fu4.github-env.next
 */
const NEXT = 1;

/**
 * Runner-provided variables whose expansion inside an echoed path is considered not
 * attacker-controlled.
 * @hime5 fu4.github-env.runner-variables
 */
const RUNNER_VARIABLES = new Set([
  "GITHUB_WORKSPACE",
  "GITHUB_ACTION_PATH",
  "RUNNER_TEMP",
  "RUNNER_TOOL_CACHE",
  "HOME",
]);

/** Tells whether an expansion reads only runner-provided variables. */
const isRunnerExpansion = (node: SyntaxNode): boolean =>
  node.type === "simple_expansion" &&
  pipe(
    namedOfType("variable_name")(node),
    Arr.every((name) => RUNNER_VARIABLES.has(name.text)),
  );

/** Tells whether a quoted argument is built only from literal text and runner variables. */
const isRunnerPath = (arg: SyntaxNode): boolean =>
  arg.type === "string" &&
  pipe(
    arg.namedChildren,
    Arr.every((child) => isType("string_content")(child) || isRunnerExpansion(child)),
  );

/** Tells whether an echoed argument holds no attacker-controlled content. */
const isSafeArg = (arg: SyntaxNode): boolean =>
  isType("word", "raw_string")(arg) ||
  (arg.namedChildren.length === SINGLE &&
    pipe(arg.namedChildren, Arr.every(isType("string_content")))) ||
  isRunnerPath(arg);

/**
 * Tells whether a command only prints static text, so redirecting it cannot inject environment
 * values.
 */
const isStaticEcho = (command: SyntaxNode): boolean =>
  Option.exists(fieldTextOf("name")(command), (name) => ECHOES.has(name)) &&
  pipe(
    fieldsOf("argument")(command),
    Arr.filter((arg) => arg.named),
    Arr.every(isSafeArg),
  );

/** Tells whether a command's redirected output may carry untrusted content. */
const isFlaggedCommand = (command: SyntaxNode): boolean =>
  command.type === "command" &&
  fieldOf("name")(command).pipe(ofType("command_name"), Option.isSome) &&
  !isStaticEcho(command);

/** Finds environment files that untrusted Bash commands redirect into. */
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

/** Tells whether a command's name fits a pattern. */
const namedMatching =
  (pattern: RegExp) =>
  (command: SyntaxNode): boolean =>
    command.type === "command" &&
    fieldOf("name")(command).pipe(
      ofType("command_name"),
      Option.exists((name) => pattern.test(name.text)),
    );

/** Finds environment files a Bash pipeline copies into through tee. */
const bashTees = (pipeline: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    namedOfType("command")(pipeline),
    Arr.filter(namedMatching(TEE)),
    Arr.flatMap((command) => bashDestinations(fieldsOf("argument")(command))),
  );

/** Collects the PowerShell variables in a node or an expandable string. */
const pwshVariables = (node: SyntaxNode): readonly SyntaxNode[] => {
  if (node.type === "expandable_string") {
    return namedOfType("variable")(node);
  }
  return Arr.filter([node], isType("variable"));
};

/** Collects the variables of a PowerShell argument, looking inside array literals. */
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

/** Finds environment files a PowerShell file redirection writes into. */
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

/** Gives the argument of a PowerShell command child, whether positional or a parameter value. */
const pwshParameterArgument = (child: SyntaxNode): readonly SyntaxNode[] => {
  if (child.type === "command_argument") {
    return [child];
  }
  if (child.type === "command_parameter") {
    return fieldOf("value")(child).pipe(ofType("command_argument"), Option.toArray);
  }
  return [];
};

/** Collects the variables of all arguments of a PowerShell command. */
const pwshArguments = (command: SyntaxNode): readonly SyntaxNode[] =>
  pipe(command.namedChildren, Arr.flatMap(pwshParameterArgument), Arr.flatMap(pwshArgument));

/** Finds environment files PowerShell writer cmdlets in a pipeline write into. */
const pwshWriters = (pipeline: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    fieldsOf("elements")(pipeline),
    Arr.filter(namedMatching(PWSH_WRITER)),
    Arr.flatMap((command) => matching(PWSH_DESTINATION)(pwshArguments(command))),
  );

/** Finds every environment file write in a Bash script through redirects or tee. */
const bashWrites = (root: SyntaxNode): readonly SyntaxNode[] => [
  ...Arr.flatMap(descendantsOfType("redirected_statement")(root), bashRedirects),
  ...Arr.flatMap(descendantsOfType("pipeline")(root), bashTees),
];

/**
 * Finds every environment file write in a PowerShell script through redirects or writer cmdlets.
 */
const pwshWrites = (root: SyntaxNode): readonly SyntaxNode[] => [
  ...Arr.flatMap(descendantsOfType("redirection")(root), pwshRedirects),
  ...Arr.flatMap(descendantsOfType("pipeline")(root), pwshWriters),
];

/** Finds every environment file a Windows cmd script redirects into. */
const cmdWrites = (run: string): readonly string[] =>
  Arr.flatMap([...Str.matchAll(CMD_WRITE)(run)], (match) =>
    pipe(
      Option.fromNullishOr(match.groups),
      Option.flatMap(Rec.get("destination")),
      Option.toArray,
    ),
  );

/**
 * Per shell dialect, how to parse a script and find its environment file writes.
 * @hime5 fu4.github-env.tree-writes
 */
const TREE_WRITES = {
  bash: { tree: treeOf, writes: bashWrites },
  pwsh: { tree: maskedTreeOf, writes: pwshWrites },
} as const;

/** Lists the environment files a run script writes to, in the step's shell dialect. */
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

/** Reports each environment file write in a run step as a possible code execution. */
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

/**
 * Tells whether a step's workflow runs on workflow_run or pull_request_target, where untrusted data
 * reaches it.
 */
const hasDangerousTrigger = (step: StepView): boolean =>
  Option.exists(
    step.job,
    (job) =>
      hasEvent(job.workflow)("workflow_run") || hasEvent(job.workflow)("pull_request_target"),
  );

/**
 * Audit reporting environment file writes that could let untrusted input run code in later steps.
 * @hime5 fu4.github-env.audit
 */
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
