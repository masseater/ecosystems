import { Array as Arr, Effect, Option, Record as Rec, String as Str, pipe } from "effect";

import { RepositoryFiles } from "./repository-files.ts";

const SOURCE_ROOT = "../..";
const SLICE_DEPTH = 2;
const APP_DEPTH = 1;
const APP = "app/";
const READ_CONCURRENCY = 16;

export interface SourceFile {
  readonly name: string;
  readonly text: string;
}

export const sliceOf = (name: string): string => {
  const parts = Str.split(name, "/");
  if (Str.startsWith(APP)(name)) {
    return Arr.join(Arr.take(parts, APP_DEPTH), "/");
  }
  return Arr.join(Arr.take(parts, SLICE_DEPTH), "/");
};

export const isTest = (name: string): boolean => Str.endsWith(".test.ts")(name);

export const sourceFiles = Effect.gen(function* sourceFiles() {
  const files = yield* RepositoryFiles;
  const root = files.join(import.meta.dirname, SOURCE_ROOT);
  const listed = yield* files.walkDirectory(root);
  const typescript = pipe(listed, Arr.filter(Str.endsWith(".ts")));
  return yield* Effect.forEach(
    typescript,
    (name) =>
      Effect.map(files.readFile(files.join(root, name)), (text): SourceFile => ({
        name,
        text: Option.getOrElse(text, () => ""),
      })),
    { concurrency: READ_CONCURRENCY },
  );
});

export const testsBySlice = (files: readonly SourceFile[]): Readonly<Record<string, string>> =>
  pipe(
    files,
    Arr.filter(({ name }) => isTest(name)),
    Arr.groupBy(({ name }) => sliceOf(name)),
    Rec.map((group) =>
      pipe(
        group,
        Arr.map(({ text }) => text),
        Arr.join("\n"),
      ),
    ),
  );

export const namesRule =
  (rule: string) =>
  (text: string): boolean =>
    new RegExp(String.raw`[\s"'\x60^]${rule}[\s"'\x60:]`, "u").test(text);
