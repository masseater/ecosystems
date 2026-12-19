import { Array as Arr, Option, String as Str, pipe } from "effect";

/** @hime5 injection-bisect.signatures.newline */
const NEWLINE = "\n";

/** @hime5 injection-bisect.signatures.start */
const START = 0;

/** @hime5 injection-bisect.signatures.one */
const ONE = 1;

/** @hime5 injection-bisect.signatures.shebang-mark */
const SHEBANG_MARK = "#!";

/** @hime5 injection-bisect.signatures.env */
const ENV = "env";

/** @hime5 injection-bisect.signatures.path-separator */
const PATH_SEPARATOR = "/";

/** @hime5 injection-bisect.signatures.quotes */
const QUOTES: readonly string[] = ['"', "'"];

const isWord = (char: string): boolean =>
  (char >= "a" && char <= "z") ||
  (char >= "A" && char <= "Z") ||
  (char >= "0" && char <= "9") ||
  char === "_";

const lengthWhile =
  (keep: (char: string) => boolean) =>
  (text: string): number =>
    pipe(Str.split("")(text), Arr.takeWhile(keep)).length;

const wordLength = lengthWhile(isWord);

const dottedLength = lengthWhile((char) => isWord(char) || char === ".");

const pathLength = lengthWhile((char) => isWord(char) || char === PATH_SEPARATOR);

const after =
  (length: number) =>
  (text: string): string =>
    Str.slice(length)(text);

const linesOf = (text: string): readonly string[] => Str.split(NEWLINE)(text);

const startsWithAny =
  (prefixes: readonly string[]) =>
  (line: string): boolean =>
    pipe(
      prefixes,
      Arr.some((prefix) => Str.startsWith(prefix)(line)),
    );

const leadingWord = (line: string, prefix: string): Option.Option<string> =>
  pipe(
    Option.liftPredicate(line, Str.startsWith(prefix)),
    Option.map(after(prefix.length)),
    Option.filter((rest) => wordLength(rest) > START),
    Option.map((rest) => after(wordLength(rest))(rest)),
  );

const skipGenerics = (rest: string): string =>
  pipe(
    Option.liftPredicate(rest, Str.startsWith("<")),
    Option.flatMap(Str.indexOf(">")),
    Option.map((close) => after(close + ONE)(rest)),
    Option.getOrElse(() => rest),
  );

const declares = (line: string, keyword: string, terminator: string): boolean =>
  pipe(
    leadingWord(line, keyword),
    Option.map(skipGenerics),
    Option.exists(Str.startsWith(terminator)),
  );

const withoutExport = (line: string): string =>
  pipe(
    Option.liftPredicate(line, Str.startsWith("export ")),
    Option.map(after("export ".length)),
    Option.getOrElse(() => line),
  );

const quoted = (rest: string): boolean =>
  pipe(
    QUOTES,
    Arr.some((quote) => Str.startsWith(quote)(rest)),
  );

const isTypeScript = (line: string): boolean => {
  const body = withoutExport(line);
  return declares(body, "interface ", " {") || declares(body, "type ", " = ");
};

const importsFrom = (line: string): boolean =>
  Str.startsWith("import ")(line) &&
  pipe(
    QUOTES,
    Arr.some((quote) => Str.includes(` from ${quote}`)(line)),
  );

const requiresModule = (line: string): boolean =>
  pipe(leadingWord(line, "const "), Option.exists(Str.startsWith(" = require(")));

const isJavaScript = (line: string): boolean =>
  importsFrom(line) ||
  startsWithAny(["export default ", "export const ", "export function ", "export class "])(line) ||
  requiresModule(line);

const importsFromModule = (line: string): boolean =>
  pipe(
    Option.liftPredicate(line, Str.startsWith("from ")),
    Option.map(after("from ".length)),
    Option.filter((rest) => dottedLength(rest) > START),
    Option.exists((rest) => Str.startsWith(" import ")(after(dottedLength(rest))(rest))),
  );

const definesPythonFunction = (line: string): boolean =>
  pipe(leadingWord(line, "def "), Option.exists(Str.startsWith("("))) &&
  Str.includes(")")(line) &&
  Str.endsWith(":")(line);

const isPython = (line: string): boolean =>
  importsFromModule(line) ||
  definesPythonFunction(line) ||
  startsWithAny(['if __name__ == "__main__":', "if __name__ == '__main__':"])(line);

const requiresRuby = (line: string): boolean =>
  pipe(
    Option.liftPredicate(line, Str.startsWith("require ")),
    Option.map(after("require ".length)),
    Option.filter(quoted),
    Option.map(after(ONE)),
    Option.exists((rest) => {
      const name = pathLength(rest);
      return name > START && quoted(after(name)(rest)) && after(name + ONE)(rest) === "";
    }),
  );

const definesRubyMethod = (line: string): boolean =>
  pipe(
    leadingWord(line, "def "),
    Option.map((rest) =>
      pipe(
        Option.liftPredicate(rest, startsWithAny(["?", "!"])),
        Option.map(after(ONE)),
        Option.getOrElse(() => rest),
      ),
    ),
    Option.exists((rest) => rest === "" || (Str.startsWith("(")(rest) && Str.endsWith(")")(rest))),
  );

const isRuby = (line: string): boolean => requiresRuby(line) || definesRubyMethod(line);

const isKotlin = (line: string): boolean =>
  startsWithAny(["fun main(", "import kotlin.", "import kotlinx."])(line);

const declaresGoPackage = (line: string): boolean =>
  pipe(
    leadingWord(line, "package "),
    Option.exists((rest) => rest === ""),
  );

const isGo = (lines: readonly string[]): boolean =>
  pipe(
    Arr.findFirstIndex(lines, declaresGoPackage),
    Option.exists((at) => pipe(Arr.drop(lines, at + ONE), Arr.some(Str.startsWith("func ")))),
  );

const isRust = (line: string): boolean =>
  startsWithAny(["use std::", "use crate::", "fn main()", "pub fn "])(line) &&
  (!Str.startsWith("pub fn ")(line) || wordLength(after("pub fn ".length)(line)) > START);

const isJava = (line: string): boolean =>
  startsWithAny(["import java."])(line) ||
  pipe(
    Option.liftPredicate(line, Str.startsWith("package ")),
    Option.map(after("package ".length)),
    Option.exists((rest) => dottedLength(rest) > START && after(dottedLength(rest))(rest) === ";"),
  );

const isCpp = (line: string): boolean =>
  startsWithAny([
    "#include <iostream>",
    "#include <vector>",
    "#include <string>",
    "#include <memory>",
    "using namespace std;",
  ])(line);

const isC = (line: string): boolean =>
  pipe(
    Option.liftPredicate(line, Str.startsWith("#include")),
    Option.map(after("#include".length)),
    Option.map(Str.trimStart),
    Option.exists(startsWithAny(["<", '"'])),
  );

const isCsharp = (line: string): boolean =>
  pipe(
    Option.liftPredicate(line, Str.startsWith("using System")),
    Option.map(after("using System".length)),
    Option.exists((rest) => Str.startsWith(";")(after(dottedLength(rest))(rest))),
  ) ||
  pipe(
    Option.liftPredicate(line, Str.startsWith("namespace ")),
    Option.map(after("namespace ".length)),
    Option.exists((rest) => dottedLength(rest) > START),
  );

const isSql = (line: string): boolean =>
  (Str.startsWith("SELECT ")(line) && Str.includes(" FROM ")(line)) ||
  startsWithAny(["INSERT INTO ", "CREATE TABLE ", "CREATE INDEX ", "CREATE VIEW ", "DELETE FROM "])(
    line,
  ) ||
  pipe(leadingWord(line, "UPDATE "), Option.exists(Str.startsWith(" SET ")));

const isSwift = (line: string): boolean =>
  pipe(["import SwiftUI", "import Foundation", "import UIKit"], Arr.contains(line));

const anyLine =
  (matches: (line: string) => boolean) =>
  (text: string): boolean =>
    pipe(linesOf(text), Arr.some(matches));

/** @hime5 injection-bisect.signatures.signatures */
export const SIGNATURES: ReadonlyMap<string, (text: string) => boolean> = new Map([
  ["typescript", anyLine(isTypeScript)],
  ["javascript", anyLine(isJavaScript)],
  ["python", anyLine(isPython)],
  ["ruby", anyLine(isRuby)],
  ["kotlin", anyLine(isKotlin)],
  ["go", (text: string): boolean => isGo(linesOf(text))],
  ["rust", anyLine(isRust)],
  ["java", anyLine(isJava)],
  ["cpp", anyLine(isCpp)],
  ["c", anyLine(isC)],
  ["csharp", anyLine(isCsharp)],
  ["sql", anyLine(isSql)],
  ["swift", anyLine(isSwift)],
]);

const shebangWords = (text: string): readonly string[] =>
  pipe(
    Arr.head(linesOf(text)),
    Option.filter(Str.startsWith(SHEBANG_MARK)),
    Option.map(after(SHEBANG_MARK.length)),
    Option.map(Str.trim),
    Option.map((line) => pipe(Str.split(" ")(line), Arr.filter(Str.isNonEmpty))),
    Option.getOrElse((): readonly string[] => []),
  );

const baseOf = (word: string): string =>
  pipe(
    Str.split(PATH_SEPARATOR)(word),
    Arr.last,
    Option.getOrElse(() => word),
  );

const usesEnv = (words: readonly string[]): boolean =>
  pipe(
    Arr.head(words),
    Option.exists((word) => baseOf(word) === ENV),
  );

export const interpreterOf = (text: string): string => {
  const words = shebangWords(text);
  const operands = pipe(
    Option.liftPredicate(words, usesEnv),
    Option.map((all) => pipe(Arr.drop(all, ONE), Arr.dropWhile(Str.startsWith("-")))),
    Option.getOrElse(() => words),
  );
  return pipe(
    Arr.head(operands),
    Option.map(baseOf),
    Option.getOrElse(() => ""),
  );
};
