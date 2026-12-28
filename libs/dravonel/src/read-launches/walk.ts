import { Array as Arr, Match, Option, Predicate, String as Str, pipe } from "effect";
import { forEachChild } from "unbash";
import type { Assignment, Command, For, Pipeline, Redirected, SyntaxNode, Word } from "unbash";

import type { Variables } from "./expansion.ts";
import { programOf } from "./launch.ts";
import { afterOptions, valued } from "./options.ts";
import { printedBy, printedTogether } from "./printed.ts";
import { givenText, writeTargets } from "./redirects.ts";
import type { Context, PipedSimple } from "./simple.ts";
import { assigned, entered, forgotten, withoutParameters } from "./variables.ts";
import { wordFields, wordText } from "./words.ts";

/** @hime5 dravonel.walk.next */
const NEXT = 1;

/** @hime5 dravonel.walk.isolated-nodes */
const ISOLATED_NODES: ReadonlySet<string> = new Set([
  "Subshell",
  "Function",
  "Coproc",
  "CommandExpansion",
  "ArithmeticCommandExpansion",
  "ProcessSubstitution",
]);

/** @hime5 dravonel.walk.printing-nodes */
const PRINTING_NODES: ReadonlySet<string> = new Set([
  "Script",
  "CompoundList",
  "Statement",
  "AndOr",
  "BraceGroup",
  "Subshell",
  "If",
  "Elif",
  "Case",
  "CaseItem",
  "While",
  "ArithmeticFor",
]);

/** @hime5 dravonel.walk.last-line-breaks */
const LAST_LINE_BREAKS = /\n+$/u;

/** @hime5 dravonel.walk.forgetters */
const FORGETTERS: ReadonlySet<string> = new Set(["read", "unset"]);

/** @hime5 dravonel.walk.enterers */
const ENTERERS: ReadonlySet<string> = new Set(["cd", "pushd"]);

/** @hime5 dravonel.walk.first */
const FIRST = 0;

/** @hime5 dravonel.walk.no-values */
const NO_VALUES = valued();

/** @hime5 dravonel.walk.prints-nothing */
const PRINTS_NOTHING: Option.Option<string> = Option.some("");

/** @hime5 dravonel.walk.outputs */
type Outputs = ReadonlyMap<string, Option.Option<string>>;

/** @hime5 dravonel.walk.walked */
interface Walked {
  readonly variables: Variables;
  readonly simples: readonly PipedSimple[];
  readonly outputs: Outputs;
  readonly printed: Option.Option<string>;
}

/** @hime5 dravonel.walk.no-outputs */
const NO_OUTPUTS: Outputs = new Map();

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
type Walk = (context: Context, node: SyntaxNode) => Walked;

const nothingWalked = (variables: Variables): Walked => ({
  variables,
  simples: [],
  outputs: NO_OUTPUTS,
  printed: PRINTS_NOTHING,
});

const walkedInTurn = <Item>(
  context: Context,
  items: Iterable<Item>,
  walk: (context: Context, item: Item) => Walked,
): Walked =>
  Arr.reduce(Arr.fromIterable(items), nothingWalked(context.variables), (before, item): Walked => {
    const after = walk({ ...context, variables: before.variables }, item);
    return {
      variables: after.variables,
      simples: [...before.simples, ...after.simples],
      outputs: new Map([...before.outputs, ...after.outputs]),
      printed: printedTogether(before.printed, after.printed),
    };
  });

const withOutputs = (variables: Variables, outputs: Outputs): Variables => {
  if (outputs.size === NO_OUTPUTS.size) {
    return variables;
  }
  const others = pipe(
    [...variables],
    Arr.filter(([key]) => !outputs.has(key)),
  );
  const printed = pipe(
    [...outputs],
    Arr.flatMap(([key, output]) =>
      pipe(
        output,
        Option.map((text) => [key, Str.replace(LAST_LINE_BREAKS, "")(text)] as const),
        Option.toArray,
      ),
    ),
  );
  return new Map([...others, ...printed]);
};

const wordsOf = (variables: Variables, command: Command): readonly string[] => [
  ...pipe(command.prefix, Arr.filter(isAssignment), Arr.map(assignmentText(variables))),
  ...pipe(Option.fromNullishOr(command.name), Option.toArray, Arr.flatMap(wordFields(variables))),
  ...pipe(command.args, Arr.flatMap(argumentFields(variables))),
];

const keptAfter = (variables: Variables, words: readonly string[], command: Command): Variables =>
  pipe(
    programOf(words),
    Option.flatMap(({ name, args }) => {
      if (FORGETTERS.has(name)) {
        return Option.some(forgotten(variables, args));
      }
      if (ENTERERS.has(name)) {
        const at = afterOptions(args, FIRST, NO_VALUES);
        return Option.some(entered(variables, Arr.get(args, at)));
      }
      return Option.none();
    }),
    Option.getOrElse(() => assigned(variables, pipe(command.args, Arr.filter(isAssignment)))),
  );

const walkedCommand = (walk: Walk, context: Context, command: Command): Walked => {
  const below = walkedInTurn(context, childrenOf(command), walk);
  const variables = withOutputs(context.variables, below.outputs);
  const words = wordsOf(variables, command);
  const kept = keptAfter(variables, words, command);
  const inside = assigned(kept, pipe(command.prefix, Arr.filter(isAssignment)));
  const own: PipedSimple = {
    ...context,
    words,
    redirectTargets: writeTargets(variables)(command.redirects),
    variables: inside,
    stdin: pipe(
      givenText(variables)(command.redirects),
      Option.orElse(() => context.stdin),
    ),
  };
  return {
    variables: Match.value(command.name).pipe(
      Match.when(Predicate.isUndefined, () => inside),
      Match.orElse(() => kept),
    ),
    simples: [own, ...below.simples],
    outputs: NO_OUTPUTS,
    printed: printedBy(own),
  };
};

const walkedRedirected = (walk: Walk, context: Context, node: Redirected): Walked => {
  const redirects = walkedInTurn(context, node.redirects, walk);
  const variables = withOutputs(context.variables, redirects.outputs);
  const stdin = pipe(
    givenText(variables)(node.redirects),
    Option.orElse(() => context.stdin),
  );
  const below = walk({ ...context, stdin }, node.command);
  const redirectTargets = writeTargets(variables)(node.redirects);
  const own: readonly PipedSimple[] = pipe(
    Option.liftPredicate(redirectTargets, Arr.isReadonlyArrayNonEmpty),
    Option.map((targets) => ({ ...context, words: [], redirectTargets: targets })),
    Option.toArray,
  );
  return { ...below, simples: [...own, ...redirects.simples, ...below.simples] };
};

const passedOn = (simple: PipedSimple): readonly string[] => [
  ...simple.words,
  ...simple.redirectTargets,
];

type Arriving = Pick<Context, "input" | "stdin">;

const passedBy = (stage: SyntaxNode, simples: readonly PipedSimple[]): readonly string[] => {
  if (stage.type === "Command") {
    return pipe(simples, Arr.take(NEXT), Arr.flatMap(passedOn));
  }
  return pipe(simples, Arr.flatMap(passedOn));
};

const stagedIn =
  (walk: Walk, context: Context) =>
  (arriving: Arriving, stage: SyntaxNode): readonly [Arriving, Walked] => {
    const staged = walk({ ...context, ...arriving }, stage);
    const input = [...arriving.input, ...passedBy(stage, staged.simples)];
    return [{ input, stdin: staged.printed }, staged];
  };

const walkedPipeline = (walk: Walk, context: Context, { commands }: Pipeline): Walked => {
  if (commands.length === NEXT) {
    return walkedInTurn(context, commands, walk);
  }
  const { input, stdin } = context;
  const [last, staged] = pipe(commands, Arr.mapAccum({ input, stdin }, stagedIn(walk, context)));
  return {
    variables: context.variables,
    simples: pipe(
      staged,
      Arr.flatMap(({ simples }) => simples),
    ),
    outputs: NO_OUTPUTS,
    printed: last.stdin,
  };
};

const walkedFor = (walk: Walk, context: Context, { name, wordlist, body }: For): Walked => {
  const listed = walkedInTurn(context, wordlist ?? [], walk);
  const variables = withOutputs(context.variables, listed.outputs);
  const values = pipe(wordlist ?? [], Arr.flatMap(wordFields(variables)));
  const repeats = Math.floor(context.repeats / Math.max(values.length, NEXT));
  if (repeats < NEXT || Arr.isReadonlyArrayEmpty(values)) {
    const unnamed = { ...context, variables: forgotten(context.variables, [name.value]) };
    const once = walk(unnamed, body);
    return { ...once, simples: [...listed.simples, ...once.simples], printed: Option.none() };
  }
  const repeated = walkedInTurn({ ...context, repeats }, values, (each, value) =>
    walk({ ...each, variables: new Map([...each.variables, [name.value, value]]) }, body),
  );
  return { ...repeated, simples: [...listed.simples, ...repeated.simples] };
};

const isIsolated = (node: SyntaxNode): boolean =>
  ISOLATED_NODES.has(node.type) || (node.type === "Statement" && node.background === true);

const contextIn = (context: Context, node: SyntaxNode): Context => {
  if (node.type === "Function") {
    return {
      ...context,
      variables: withoutParameters(context.variables),
      stdin: Option.none(),
      input: [],
    };
  }
  return context;
};

const outputsOf = (node: SyntaxNode, below: Walked): Outputs => {
  if (node.type === "CommandExpansion" || node.type === "ProcessSubstitution") {
    return new Map([[node.text, below.printed]]);
  }
  return below.outputs;
};

const printedIn = (node: SyntaxNode, { printed }: Walked): Option.Option<string> => {
  if (PRINTING_NODES.has(node.type)) {
    return printed;
  }
  return PRINTS_NOTHING;
};

const walkedOther = (walk: Walk, context: Context, node: SyntaxNode): Walked => {
  const below = walkedInTurn(contextIn(context, node), childrenOf(node), walk);
  const seen = { ...below, outputs: outputsOf(node, below), printed: printedIn(node, below) };
  if (isIsolated(node)) {
    return { ...seen, variables: context.variables };
  }
  return seen;
};

const walked: Walk = (context, node) =>
  Match.value(node).pipe(
    Match.discriminators("type")({
      Pipeline: (pipeline) => walkedPipeline(walked, context, pipeline),
      Command: (command) => walkedCommand(walked, context, command),
      Redirected: (redirected) => walkedRedirected(walked, context, redirected),
      For: (loop) => walkedFor(walked, context, loop),
    }),
    Match.orElse((other) => walkedOther(walked, context, other)),
  );

export const simpleCommandsOf = (script: SyntaxNode, context: Context): readonly PipedSimple[] =>
  walked(context, script).simples;
