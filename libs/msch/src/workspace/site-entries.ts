import { DECLARATION_SUFFIXES as DECLARATION_EXTENSIONS } from "@r_masseater/hime5";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
import { Array as Arr, Effect, Option, String as Str, pipe } from "effect";
import { extname } from "pathe";
import { parse } from "vite-plus";

/** @hime5 msch.site-entries.read-concurrency */
const READ_CONCURRENCY = 16;

/** @hime5 msch.site-entries.script */
const SCRIPT_EXTENSIONS = new Set([".ts", ".tsx", ".mts", ".cts"]);

/** @hime5 msch.site-entries.server-entry-import */
const SERVER_ENTRY_MODULE = "@effect/ui/html/HtmlServerHttp";

const isSkipped = (file: string): boolean =>
  Str.includes(".test.")(file) ||
  pipe(
    DECLARATION_EXTENSIONS,
    Arr.some((extension) => Str.endsWith(extension)(file)),
  );

const parseScript = (file: string, source: string): ReturnType<typeof parse> => {
  if (extname(file) === ".tsx") {
    return parse(file, source, { lang: "tsx" });
  }
  return parse(file, source, { lang: "ts" });
};

const importsServerEntry = Effect.fn("importsServerEntry")(function* importsServerEntry(
  file: string,
  text: Option.Option<string>,
) {
  if (Option.isNone(text) || !Str.includes(SERVER_ENTRY_MODULE)(text.value)) {
    return false;
  }
  const parsed = yield* Effect.promise(() => parseScript(file, text.value));
  return pipe(
    parsed.module.staticImports,
    Arr.some((entry) => entry.moduleRequest.value === SERVER_ENTRY_MODULE),
  );
});

export const siteEntries = Effect.fn("siteEntries")(function* siteEntries(root: string) {
  const files = yield* RepositoryFiles;
  const listed = yield* files.listedFiles(root);
  const candidates = pipe(
    listed,
    Arr.filter((file) => SCRIPT_EXTENSIONS.has(extname(file)) && !isSkipped(file)),
  );
  const matched = yield* Effect.forEach(
    candidates,
    (file) =>
      Effect.gen(function* checkCandidate() {
        const text = yield* files.readFile(files.join(root, file));
        const isEntry = yield* importsServerEntry(file, text);
        if (isEntry) {
          return Option.some(file);
        }
        return Option.none();
      }),
    { concurrency: READ_CONCURRENCY },
  );
  return Arr.getSomes(matched);
});
