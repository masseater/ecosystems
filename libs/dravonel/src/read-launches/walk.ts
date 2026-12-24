import { Array as Arr, Option, Predicate, pipe } from "effect";
import { forEachChild } from "unbash";
import type {
  Assignment,
  Command,
  CommandNode,
  Pipeline,
  Redirect,
  Redirected,
  Redirection,
  SyntaxNode,
  Word,
} from "unbash";

import { printedBy } from "./printed.ts";
import type { PipedSimple } from "./simple.ts";
import { documentText, wordFields, wordText } from "./words.ts";
import type { Variables } from "./words.ts";

/** @hime5 dravonel.walk.write-redirects */
const WRITE_REDIRECTS: ReadonlySet<string> = new Set([">", ">>", ">|", "&>", "&>>"]);

/** @hime5 dravonel.walk.duplicating-redirect */
const DUPLICATING_REDIRECT = ">&";

/** @hime5 dravonel.walk.descriptor */
const DESCRIPTOR = /^(?:\d+-?|-)$/u;

/** @hime5 dravonel.walk.single */
const SINGLE = 1;

/** @hime5 dravonel.walk.isolated-nodes */
const ISOLATED_NODES: ReadonlySet<string> = new Set([
  "Subshell",
  "Function",
  "Coproc",
  "CommandExpansion",
  "ArithmeticCommandExpansion",
  "ProcessSubstitution",
]);

/** @hime5 dravonel.walk.walked */
interface Walked {
  readonly variables: Variables;
  readonly simples: readonly PipedSimple[];
}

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

const assignedValue =
  (variables: Variables) =>
  ({ name, value, append, index }: Assignment): Option.Option<string> => {
    if (value.type !== "Word" || Predicate.isNotUndefined(index)) {
      return Option.none();
    }
    const text = wordText(variables)(value);
    if (append === true) {
      return Option.some(`${variables.get(name) ?? `\${${name}}`}${text}`);
    }
    return Option.some(text);
  };

const assigned = (variables: Variables, assignments: readonly Assignment[]): Variables =>
  Arr.reduce(assignments, variables, (known, assignment) =>
    pipe(
      assignedValue(known)(assignment),
      Option.match({
        onNone: () => known,
        onSome: (value) => new Map([...known, [assignment.name, value]]),
      }),
    ),
  );

const isWriting =
  (variables: Variables) =>
  ({ operator, target }: Redirect): boolean =>
    WRITE_REDIRECTS.has(operator) ||
    (operator === DUPLICATING_REDIRECT &&
      Predicate.isNotUndefined(target) &&
      !DESCRIPTOR.test(wordText(variables)(target)));

const writeTargets =
  (variables: Variables) =>
  (redirects: readonly Redirection[]): readonly string[] =>
    pipe(
      redirects,
      Arr.flatMap((redirect) => {
        if (redirect.type === "Redirect" && isWriting(variables)(redirect)) {
          return pipe(
            Option.fromNullishOr(redirect.target),
            Option.map(wordText(variables)),
            Option.toArray,
          );
        }
        return [];
      }),
    );

const givenText =
  (variables: Variables) =>
  (redirect: Redirection): Option.Option<string> => {
    if (redirect.type === "HereDoc") {
      return Option.some(documentText(variables)(redirect));
    }
    if (redirect.type === "HereString") {
      return pipe(Option.fromNullishOr(redirect.target), Option.map(wordText(variables)));
    }
    return Option.none();
  };

const stdinOf = (variables: Variables, redirects: readonly Redirection[]): Option.Option<string> =>
  pipe(redirects, Arr.map(givenText(variables)), Arr.getSomes, Arr.last);

/** @hime5 dravonel.walk.append-operator */
const APPEND = "+=";
/** @hime5 dravonel.walk.assign-operator */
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

const argumentFields =
  (variables: Variables) =>
  (argument: Word | Assignment): readonly string[] => {
    if (isWord(argument)) {
      return wordFields(variables)(argument);
    }
    return [assignmentText(variables)(argument)];
  };

/** @hime5 dravonel.walk.walk */
type Walk = (variables: Variables, node: SyntaxNode) => Walked;

const isIsolated = (node: SyntaxNode): boolean =>
  ISOLATED_NODES.has(node.type) || (node.type === "Statement" && node.background === true);

const walkedBelow = (walk: Walk, variables: Variables, node: SyntaxNode): Walked =>
  Arr.reduce(
    childrenOf(node),
    { variables, simples: Arr.empty<PipedSimple>() },
    (before: Walked, child): Walked => {
      const after = walk(before.variables, child);
      return { variables: after.variables, simples: [...before.simples, ...after.simples] };
    },
  );

const wordsOf = (variables: Variables, command: Command): readonly string[] => [
  ...pipe(command.prefix, Arr.filter(isAssignment), Arr.map(assignmentText(variables))),
  ...pipe(Option.fromNullishOr(command.name), Option.toArray, Arr.flatMap(wordFields(variables))),
  ...pipe(command.args, Arr.flatMap(argumentFields(variables))),
];

const walkedCommand = (walk: Walk, variables: Variables, command: Command): Walked => {
  const kept = assigned(variables, pipe(command.args, Arr.filter(isAssignment)));
  const inside = assigned(kept, pipe(command.prefix, Arr.filter(isAssignment)));
  const own: PipedSimple = {
    words: wordsOf(variables, command),
    redirectTargets: writeTargets(variables)(command.redirects),
    variables: inside,
    stdin: stdinOf(variables, command.redirects),
    input: [],
  };
  const simples = [own, ...walkedBelow(walk, variables, command).simples];
  if (Predicate.isUndefined(command.name)) {
    return { variables: inside, simples };
  }
  return { variables: kept, simples };
};

const redirectedSimple = (variables: Variables, node: Redirected): readonly PipedSimple[] => {
  const redirectTargets = writeTargets(variables)(node.redirects);
  if (Arr.isReadonlyArrayEmpty(redirectTargets)) {
    return [];
  }
  return [{ words: [], redirectTargets, variables, stdin: Option.none(), input: [] }];
};

const passedOn = (simple: PipedSimple): readonly string[] => [
  ...simple.words,
  ...simple.redirectTargets,
];

/** @hime5 dravonel.walk.arriving */
interface Arriving {
  readonly input: readonly string[];
  readonly text: Option.Option<string>;
}

/** @hime5 dravonel.walk.nothing-arrives */
const NOTHING_ARRIVES: Arriving = { input: [], text: Option.none() };

const isOwn = (stage: CommandNode): boolean =>
  stage.type === "Command" || stage.type === "Redirected";

const stagedIn =
  (walk: Walk, variables: Variables) =>
  ({ input, text }: Arriving, stage: CommandNode): readonly [Arriving, readonly PipedSimple[]] => {
    const { simples } = walk(variables, stage);
    const own = pipe(
      Arr.head(simples),
      Option.filter(() => isOwn(stage)),
      Option.map((simple): PipedSimple => ({
        ...simple,
        input,
        stdin: pipe(
          simple.stdin,
          Option.orElse(() => text),
        ),
      })),
      Option.toArray,
    );
    return [
      {
        input: [...input, ...pipe(own, Arr.flatMap(passedOn))],
        text: pipe(Arr.head(own), Option.flatMap(printedBy)),
      },
      [...own, ...Arr.drop(simples, own.length)],
    ];
  };

const walkedPipeline = (walk: Walk, variables: Variables, { commands }: Pipeline): Walked => {
  if (commands.length === SINGLE) {
    return pipe(
      Arr.head(commands),
      Option.match({
        onNone: () => ({ variables, simples: [] }),
        onSome: (command) => walk(variables, command),
      }),
    );
  }
  const [, staged] = pipe(commands, Arr.mapAccum(NOTHING_ARRIVES, stagedIn(walk, variables)));
  return { variables, simples: Arr.flatten(staged) };
};

const walked: Walk = (variables, node) => {
  if (node.type === "Pipeline") {
    return walkedPipeline(walked, variables, node);
  }
  if (node.type === "Command") {
    return walkedCommand(walked, variables, node);
  }
  const below = walkedBelow(walked, variables, node);
  if (isIsolated(node)) {
    return { variables, simples: below.simples };
  }
  if (node.type === "Redirected") {
    return { ...below, simples: [...redirectedSimple(variables, node), ...below.simples] };
  }
  return below;
};

export const simpleCommandsOf = (
  script: SyntaxNode,
  variables: Variables,
): readonly PipedSimple[] => walked(variables, script).simples;
