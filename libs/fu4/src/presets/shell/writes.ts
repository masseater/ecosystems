import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldsOf } from "#/presets/syntax/index.ts";

import { commandNameOf } from "./command-name.ts";

/** A variable a builtin command stores into, and whether the stored value is an integer. */
export interface Write {
  readonly node: SyntaxNode;
  readonly name: string;
  readonly integer: boolean;
}

/**
 * Offset from an option to the argument it takes, and from the getopts option string to its
 * variable.
 * @hime5 fu4.writes.next-offset
 */
const NEXT = 1;

/**
 * Pattern of a valid shell variable name.
 * @hime5 fu4.writes.identifier
 */
const IDENTIFIER = /^[A-Za-z_]\w*$/u;

/**
 * Pattern of a redirection that stores a new file descriptor number into a variable, such as {fd}.
 * @hime5 fu4.writes.descriptor
 */
const DESCRIPTOR = /^\{(?<name>[A-Za-z_]\w*)\}$/u;

/**
 * Options of read that take an argument, which therefore is not a variable to store into.
 * @hime5 fu4.writes.read-options-with-value
 */
const READ_OPTIONS_WITH_VALUE = new Set(["-a", "-d", "-i", "-n", "-N", "-p", "-t", "-u"]);

/**
 * Options of mapfile and readarray that take an argument, which therefore is not the target array.
 * @hime5 fu4.writes.mapfile-options-with-value
 */
const MAPFILE_OPTIONS_WITH_VALUE = new Set(["-d", "-n", "-O", "-s", "-u", "-C", "-c"]);

/** Tells whether an argument is a plain word that can name a variable. */
const isIdentifier = (node: SyntaxNode): boolean =>
  node.type === "word" && IDENTIFIER.test(node.text);

/** Arguments that are neither options nor the values those options take. */
const operands = (args: readonly SyntaxNode[], withValue: ReadonlySet<string>): SyntaxNode[] => {
  const found: SyntaxNode[] = [];
  let skip = false;
  for (const arg of args) {
    if (skip) {
      skip = false;
    } else if (withValue.has(arg.text)) {
      skip = true;
    } else if (!Str.startsWith("-")(arg.text)) {
      found.push(arg);
    }
  }
  return found;
};

/** Argument that follows a given option, if any. */
const after = (args: readonly SyntaxNode[], flag: string): readonly SyntaxNode[] =>
  pipe(
    Arr.findFirstIndex(args, (arg) => arg.text === flag),
    Option.flatMap((index) => Arr.get(args, index + NEXT)),
    Option.toArray,
  );

/** Arguments that read, mapfile, printf -v, wait -p and getopts store into. */
const targetsOf = (name: string, args: readonly SyntaxNode[]): readonly SyntaxNode[] => {
  switch (name) {
    case "read": {
      return operands(args, READ_OPTIONS_WITH_VALUE);
    }
    case "mapfile":
    case "readarray": {
      return pipe(Arr.last(operands(args, MAPFILE_OPTIONS_WITH_VALUE)), Option.toArray);
    }
    case "printf": {
      return after(args, "-v");
    }
    case "wait": {
      return after(args, "-p");
    }
    case "getopts": {
      const found = operands(args, new Set());
      return pipe(Arr.get(found, NEXT), Option.toArray);
    }
    default: {
      return [];
    }
  }
};

/** Variable that a {name} redirection stores a file descriptor in. */
export const descriptorOf = (node: SyntaxNode): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(DESCRIPTOR.exec(node.text)),
    Option.flatMapNullishOr((match) => match.groups),
    Option.flatMapNullishOr((groups) => groups["name"]),
  );

/**
 * Variables a command assigns through builtins and descriptor redirections, so the analysis can
 * track their safety.
 */
export const commandWrites = (command: SyntaxNode): readonly Write[] => {
  const name = Option.getOrElse(commandNameOf(command), () => "");
  const args = fieldsOf("argument")(command);
  const integer = name === "wait";
  const named = pipe(
    targetsOf(name, args),
    Arr.filter(isIdentifier),
    Arr.map((node): Write => ({ node, name: node.text, integer })),
  );
  const descriptors = pipe(
    args,
    Arr.flatMap((node) =>
      pipe(
        descriptorOf(node),
        Option.map((found): Write => ({ node, name: found, integer: true })),
        Option.toArray,
      ),
    ),
  );
  return [...named, ...descriptors];
};
