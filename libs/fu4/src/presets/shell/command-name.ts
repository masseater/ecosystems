import { Array as Arr, Option, String as Str, pipe } from "effect";

import type { SyntaxNode } from "#/config/index.ts";
import { fieldOf, fieldsOf } from "#/presets/syntax/index.ts";

/**
 * Backslash escape in an unquoted word, which stands for the escaped character.
 * @hime5 fu4.command-name.word-escape
 */
const WORD_ESCAPE = /\\(?<char>.)/gsu;

/**
 * Backslash escapes that a double-quoted string resolves; other backslashes stay literal.
 * @hime5 fu4.command-name.string-escape
 */
const STRING_ESCAPE = /\\(?<char>[$`"\\\n])/gu;

/**
 * Length of the quote around a single-quoted string.
 * @hime5 fu4.command-name.quote-length
 */
const QUOTE = 1;

/**
 * Commands that run the command given as their first argument, so that argument is the real command
 * name.
 * @hime5 fu4.command-name.wrappers
 */
const WRAPPERS = new Set(["busybox", "builtin", "command", "run"]);

/**
 * Options of exec that take an argument, skipped when finding the command it runs.
 * @hime5 fu4.command-name.exec-options-with-value
 */
const EXEC_OPTIONS_WITH_VALUE = new Set(["-a"]);

/**
 * Text a word stands for once quotes and escapes are resolved, or none when it contains an
 * expansion.
 */
const literalPart = (node: SyntaxNode): Option.Option<string> => {
  switch (node.type) {
    case "word":
    case "number": {
      return Option.some(Str.replaceAll(WORD_ESCAPE, "$<char>")(node.text));
    }
    case "raw_string": {
      return Option.some(Str.slice(QUOTE, -QUOTE)(node.text));
    }
    case "string_content": {
      return Option.some(Str.replaceAll(STRING_ESCAPE, "$<char>")(node.text));
    }
    case "string":
    case "concatenation": {
      const parts = pipe(node.namedChildren, Arr.map(literalPart));
      return pipe(Option.all(parts), Option.map(Arr.join("")));
    }
    default: {
      return Option.none();
    }
  }
};

/** Text a word or command name stands for when it holds no expansion. */
export const literalOf = (node: SyntaxNode): Option.Option<string> => {
  if (node.type === "command_name") {
    return pipe(Arr.head(node.namedChildren), Option.flatMap(literalPart));
  }
  return literalPart(node);
};

/** Tells whether an argument is an option. */
const isFlag = (text: string): boolean => Str.startsWith("-")(text);

/** Command that exec runs, skipping its options. */
const execTarget = (args: readonly SyntaxNode[]): Option.Option<SyntaxNode> => {
  let skip = false;
  for (const arg of args) {
    const { text } = arg;
    if (skip) {
      skip = false;
    } else if (EXEC_OPTIONS_WITH_VALUE.has(text)) {
      skip = true;
    } else if (!isFlag(text)) {
      return Option.some(arg);
    }
  }
  return Option.none();
};

/** Command a wrapper or exec runs in place of itself. */
const effectiveName = (name: string, args: readonly SyntaxNode[]): Option.Option<SyntaxNode> => {
  if (WRAPPERS.has(name)) {
    return pipe(
      Arr.head(args),
      Option.filter((arg) => !isFlag(arg.text)),
    );
  }
  if (name === "exec") {
    return execTarget(args);
  }
  return Option.none();
};

/** A command's name node, its literal text, and the command it runs through a wrapper. */
interface CommandTarget {
  readonly name: SyntaxNode;
  readonly text: Option.Option<string>;
  readonly wrapped: Option.Option<SyntaxNode>;
}

/** Reads the name of a command and the command it runs through a wrapper. */
const targetOf = (node: SyntaxNode): Option.Option<CommandTarget> =>
  pipe(
    fieldOf("name")(node),
    Option.map((name) => {
      const text = literalOf(name);
      return {
        name,
        text,
        wrapped: pipe(
          text,
          Option.flatMap((word) => effectiveName(word, fieldsOf("argument")(node))),
        ),
      };
    }),
  );

/** Word that names the command actually run, looking through wrappers such as command and exec. */
export const effectiveWordOf = (node: SyntaxNode): Option.Option<SyntaxNode> =>
  pipe(
    targetOf(node),
    Option.flatMap(({ name, wrapped }) =>
      Option.orElse(wrapped, () => Arr.head(name.namedChildren)),
    ),
  );

/** Name of the command actually run, looking through wrappers such as command and exec. */
export const commandNameOf = (node: SyntaxNode): Option.Option<string> =>
  pipe(
    targetOf(node),
    Option.flatMap(({ text, wrapped }) =>
      pipe(
        text,
        Option.map((name) =>
          pipe(
            wrapped,
            Option.flatMap(literalOf),
            Option.getOrElse(() => name),
          ),
        ),
      ),
    ),
  );

/** Last path segment of a command name, so a command given by path matches its plain name. */
export const basenameOf = (name: string): string =>
  pipe(
    Str.split("/")(name),
    Arr.last,
    Option.getOrElse(() => name),
  );
