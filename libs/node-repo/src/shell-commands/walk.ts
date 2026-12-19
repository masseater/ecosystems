import { Array as Arr, Option, Predicate, pipe } from "effect";
import { forEachChild } from "unbash";
import type {
  Assignment,
  Command,
  CommandNode,
  Pipeline,
  Redirected,
  Redirection,
  SyntaxNode,
  Word,
} from "unbash";

import type { PipedSimple } from "#/shell-commands/types.ts";
import { wordText } from "#/shell-commands/words.ts";
import type { Variables } from "#/shell-commands/words.ts";

/** @hime5 node-repo.shell-commands.walk.write-redirects */
const WRITE_REDIRECTS: ReadonlySet<string> = new Set([">", ">>", ">|", "&>", "&>>"]);

/** @hime5 node-repo.shell-commands.walk.collector */
type Collector = (node: SyntaxNode) => readonly PipedSimple[];

const childrenOf = (node: SyntaxNode): readonly SyntaxNode[] => {
  const found: SyntaxNode[] = [];
  forEachChild(node, (child) => {
    found.push(child);
  });
  return found;
};

const isWord = (node: { readonly type: string }): node is Word => node.type === "Word";

const isAssignment = (node: { readonly type: string }): node is Assignment =>
  node.type === "Assignment";

const ownAssignment = (node: SyntaxNode): readonly (readonly [string, string])[] => {
  if (
    node.type === "Assignment" &&
    node.value.type === "Word" &&
    Predicate.isUndefined(node.index) &&
    node.append !== true
  ) {
    return [[node.name, wordText(new Map())(node.value)]];
  }
  return [];
};

const assignedIn = (node: SyntaxNode): readonly (readonly [string, string])[] => [
  ...ownAssignment(node),
  ...pipe(childrenOf(node), Arr.flatMap(assignedIn)),
];

export const variablesOf = (script: SyntaxNode, inherited: Variables): Variables =>
  new Map([...inherited, ...assignedIn(script)]);

const writeTargets =
  (variables: Variables) =>
  (redirects: readonly Redirection[]): readonly string[] =>
    pipe(
      redirects,
      Arr.flatMap((redirect) => {
        if (redirect.type === "Redirect" && WRITE_REDIRECTS.has(redirect.operator)) {
          return pipe(
            Option.fromNullishOr(redirect.target),
            Option.map(wordText(variables)),
            Option.toArray,
          );
        }
        return [];
      }),
    );

/** @hime5 node-repo.shell-commands.walk.append-operator */
const APPEND = "+=";
/** @hime5 node-repo.shell-commands.walk.assign-operator */
const ASSIGN = "=";

const operatorOf = (assignment: Assignment): string => {
  if (assignment.append === true) {
    return APPEND;
  }
  return ASSIGN;
};

const assignmentText =
  (variables: Variables) =>
  (assignment: Assignment): string => {
    if (assignment.value.type === "Word" && Predicate.isUndefined(assignment.index)) {
      return `${assignment.name}${operatorOf(assignment)}${wordText(variables)(assignment.value)}`;
    }
    return assignment.text;
  };

const argumentText =
  (variables: Variables) =>
  (argument: Word | Assignment): string => {
    if (isWord(argument)) {
      return wordText(variables)(argument);
    }
    return assignmentText(variables)(argument);
  };

const commandSimple = (variables: Variables, command: Command): PipedSimple => ({
  words: [
    ...pipe(command.prefix, Arr.filter(isAssignment), Arr.map(assignmentText(variables))),
    ...pipe(Option.fromNullishOr(command.name), Option.map(wordText(variables)), Option.toArray),
    ...pipe(command.args, Arr.map(argumentText(variables))),
  ],
  redirectTargets: writeTargets(variables)(command.redirects),
  input: [],
});

const redirectedSimple = (variables: Variables, node: Redirected): readonly PipedSimple[] => {
  const redirectTargets = writeTargets(variables)(node.redirects);
  if (Arr.isReadonlyArrayEmpty(redirectTargets)) {
    return [];
  }
  return [{ words: [], redirectTargets, input: [] }];
};

const ownOf = (variables: Variables, node: SyntaxNode): readonly PipedSimple[] => {
  if (node.type === "Command") {
    return [commandSimple(variables, node)];
  }
  if (node.type === "Redirected") {
    return redirectedSimple(variables, node);
  }
  return [];
};

const piped = (simple: PipedSimple): readonly string[] => [
  ...simple.input,
  ...simple.words,
  ...simple.redirectTargets,
];

const collectBelow = (collect: Collector, node: SyntaxNode): readonly PipedSimple[] =>
  pipe(childrenOf(node), Arr.flatMap(collect));

const stagedOf =
  (variables: Variables, collect: Collector) =>
  (
    input: readonly string[],
    stage: CommandNode,
  ): readonly [readonly string[], readonly PipedSimple[]] => {
    const fed = pipe(
      ownOf(variables, stage),
      Arr.map((simple): PipedSimple => ({ ...simple, input })),
    );
    return [
      [
        ...input,
        ...pipe(
          fed,
          Arr.flatMap((simple) => piped({ ...simple, input: [] })),
        ),
      ],
      [...fed, ...collectBelow(collect, stage)],
    ];
  };

const pipelineOf = (
  variables: Variables,
  collect: Collector,
  pipeline: Pipeline,
): readonly PipedSimple[] => {
  const nothingYet: readonly string[] = [];
  const [, staged] = pipe(
    pipeline.commands,
    Arr.mapAccum(nothingYet, stagedOf(variables, collect)),
  );
  return Arr.flatten(staged);
};

const collectIn =
  (variables: Variables): Collector =>
  (node) => {
    const collect = collectIn(variables);
    if (node.type === "Pipeline") {
      return pipelineOf(variables, collect, node);
    }
    return [...ownOf(variables, node), ...collectBelow(collect, node)];
  };

export const simpleCommandsOf = (
  script: SyntaxNode,
  variables: Variables,
): readonly PipedSimple[] => collectIn(variables)(script);
