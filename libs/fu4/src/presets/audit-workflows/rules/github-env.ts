import { Array as Arr, Option, String as Str, pipe } from "effect";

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

/** @hime5 fu4.github-env.meta */
const meta = { ident: "github-env", desc: "dangerous use of environment file" } as const;

/** @hime5 fu4.github-env.bash-destinations */
const BASH_DESTINATIONS = new Set(["GITHUB_ENV", "GITHUB_PATH"]);

/** @hime5 fu4.github-env.pwsh-destinations */
const PWSH_DESTINATIONS: readonly string[] = ["ENV:GITHUB_ENV", "ENV:GITHUB_PATH"];

/** @hime5 fu4.github-env.pwsh-writers */
const PWSH_WRITERS: readonly string[] = ["out-file", "add-content", "set-content", "tee-object"];

/** @hime5 fu4.github-env.cmd-destinations */
const CMD_DESTINATIONS: readonly string[] = ["GITHUB_ENV", "GITHUB_PATH"];

/** @hime5 fu4.github-env.tee-command */
const TEE_COMMAND = "tee";

/** @hime5 fu4.github-env.echoes */
const ECHOES = new Set(["echo", "printf"]);

/** @hime5 fu4.github-env.start */
const START = 0;

/** @hime5 fu4.github-env.redirect-char */
const REDIRECT = ">";

/** @hime5 fu4.github-env.quote-char */
const DOUBLE_QUOTE = '"';

/** @hime5 fu4.github-env.percent-char */
const PERCENT = "%";

const isPwshDestination = (text: string): boolean => {
  const upper = Str.toUpperCase(text);
  return pipe(
    PWSH_DESTINATIONS,
    Arr.some((destination) => Str.includes(destination)(upper)),
  );
};

const isPwshWriter = (text: string): boolean => {
  const lower = Str.toLowerCase(text);
  return pipe(
    PWSH_WRITERS,
    Arr.some((writer) => Str.includes(writer)(lower)),
  );
};

const isTee = (text: string): boolean => Str.includes(TEE_COMMAND)(text);

const matching =
  (predicate: (text: string) => boolean) =>
  (nodes: readonly SyntaxNode[]): readonly SyntaxNode[] =>
    pipe(
      nodes,
      Arr.filter((node) => predicate(node.text)),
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
  matching((text) => BASH_DESTINATIONS.has(text))(pipe(nodes, Arr.flatMap(bashTargets)));

/** @hime5 fu4.github-env.single-child */
const SINGLE = 1;

/** @hime5 fu4.github-env.next */
const NEXT = 1;

/** @hime5 fu4.github-env.runner-variables */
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
  (predicate: (text: string) => boolean) =>
  (command: SyntaxNode): boolean =>
    command.type === "command" &&
    fieldOf("name")(command).pipe(
      ofType("command_name"),
      Option.exists((name) => predicate(name.text)),
    );

const bashTees = (pipeline: SyntaxNode): readonly SyntaxNode[] =>
  pipe(
    namedOfType("command")(pipeline),
    Arr.filter(namedMatching(isTee)),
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
    matching(isPwshDestination),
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
    Arr.filter(namedMatching(isPwshWriter)),
    Arr.flatMap((command) => matching(isPwshDestination)(pwshArguments(command))),
  );

const bashWrites = (root: SyntaxNode): readonly SyntaxNode[] => [
  ...Arr.flatMap(descendantsOfType("redirected_statement")(root), bashRedirects),
  ...Arr.flatMap(descendantsOfType("pipeline")(root), bashTees),
];

const pwshWrites = (root: SyntaxNode): readonly SyntaxNode[] => [
  ...Arr.flatMap(descendantsOfType("redirection")(root), pwshRedirects),
  ...Arr.flatMap(descendantsOfType("pipeline")(root), pwshWriters),
];

const stripLeadingQuote = (trimmed: string): string => {
  if (Str.startsWith(DOUBLE_QUOTE)(trimmed)) {
    return Str.slice(DOUBLE_QUOTE.length)(trimmed);
  }
  return trimmed;
};

const cmdDestinationAfterRedirect = (after: string): Option.Option<string> => {
  const unquoted = stripLeadingQuote(Str.trimStart(after));
  if (!Str.startsWith(PERCENT)(unquoted)) {
    return Option.none();
  }
  const rest = Str.slice(PERCENT.length)(unquoted);
  const upper = Str.toUpperCase(rest);
  return pipe(
    CMD_DESTINATIONS,
    Arr.findFirst((destination) => Str.startsWith(`${destination}${PERCENT}`)(upper)),
    Option.map((destination) => Str.slice(START, destination.length)(rest)),
  );
};

const afterRedirect = (line: string, found: number): number => {
  if (line[found + NEXT] === REDIRECT) {
    return found + NEXT + NEXT;
  }
  return found + NEXT;
};

const nextRedirect = (line: string, offset: number): Option.Option<number> =>
  pipe(
    Str.indexOf(REDIRECT)(Str.slice(offset)(line)),
    Option.map((relFound) => afterRedirect(line, offset + relFound)),
  );

const cmdLineWriteFrom = (line: string, offset: number): Option.Option<string> =>
  pipe(
    nextRedirect(line, offset),
    Option.flatMap((afterStart) =>
      Option.orElse(cmdDestinationAfterRedirect(Str.slice(afterStart)(line)), () =>
        cmdLineWriteFrom(line, afterStart),
      ),
    ),
  );

const cmdLineWrite = (line: string): Option.Option<string> => cmdLineWriteFrom(line, NEXT);

const cmdWrites = (run: string): readonly string[] =>
  pipe(Str.split("\n")(run), Arr.map(cmdLineWrite), Arr.getSomes);

/** @hime5 fu4.github-env.tree-writes */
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

/** @hime5 fu4.github-env.audit */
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
