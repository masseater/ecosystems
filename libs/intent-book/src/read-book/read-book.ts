import { PACKAGE_JSON_FILE } from "@r_masseater/node-repo/kestrion";
import type { VersionedPackageJson } from "@r_masseater/node-repo/kestrion";
import { readVersionedPackageJson } from "@r_masseater/node-repo/kestrion/npm";
import {
  Array as Arr,
  Boolean as Bool,
  Effect,
  FileSystem,
  Match,
  Option,
  Path,
  Predicate,
  Record as Rec,
  Schema,
  String as Str,
  pipe,
} from "effect";

import type { Book, Reference, Skill } from "#/book/index.ts";
import { parseSkill } from "#/book/index.ts";

import { NoSkillsError } from "./no-skills-error.ts";

const taggedError = Schema.TaggedError;

export class BookReadError extends taggedError<BookReadError, { readonly brand: unique symbol }>()(
  "BookReadError",
  {
    directory: Schema.String,
    reason: Schema.String,
  },
) {}

type Repository = NonNullable<VersionedPackageJson["repository"]>;

/** @hime5 intent-book.read-book.skills-directory Directory of a package that holds its agent skills. */
const SKILLS_DIRECTORY = "skills";

/** @hime5 intent-book.read-book.skill-file Entry file of each skill directory. */
const SKILL_FILE = "SKILL.md";

/** @hime5 intent-book.read-book.markdown Extension of the reference files a skill includes. */
const MARKDOWN = ".md";

/** @hime5 intent-book.read-book.root-entry Directory name a skill file at the skills root reports, which is not a skill. */
const ROOT_ENTRY = ".";

/** @hime5 intent-book.read-book.git-prefix Protocol prefix stripped from git repository URLs. */
const GIT_PREFIX = /^git\+/u;

/** @hime5 intent-book.read-book.git-suffix Extension stripped from the end of git repository URLs. */
const GIT_SUFFIX = /\.git$/u;

/** @hime5 intent-book.read-book.shorthand Pattern of a GitHub owner and repository written without a URL. */
const SHORTHAND = /^(?:github:)?(?<slug>[\w.-]+\/[\w.-]+)$/u;

/** @hime5 intent-book.read-book.file-concurrency How many skill files are read at once. */
const FILE_CONCURRENCY = 16;

/** @hime5 intent-book.read-book.read-concurrency How many packages are read at once. */
const READ_CONCURRENCY = 4;

/** @hime5 intent-book.read-book.one-directory Count dropped to tell whether more than one package was asked for, so one without skills can be skipped. */
const ONE_DIRECTORY = 1;

const githubSlug = (value: string): Option.Option<string> =>
  pipe(
    value,
    Str.match(SHORTHAND),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "slug")),
  );

const repositoryUrl = (value: string): string =>
  pipe(
    githubSlug(value),
    Option.match({
      onNone: () => pipe(value, Str.replace(GIT_PREFIX, ""), Str.replace(GIT_SUFFIX, "")),
      onSome: (slug) => `https://github.com/${slug}`,
    }),
  );

const repositoryText = (repository: Repository): string =>
  Match.value(repository).pipe(
    Match.when(Predicate.isString, (text) => text),
    Match.orElse((described) => described.url),
  );

const repositoryDirectory = (repository: Repository): Option.Option<string> =>
  Match.value(repository).pipe(
    Match.when(Predicate.isString, () => Option.none<string>()),
    Match.orElse((described) => Option.fromNullishOr(described.directory)),
  );

const sortedNames = (names: readonly string[]): readonly string[] =>
  pipe(names, Arr.sortBy(Str.Order));

const nestedDirectories = (name: string, names: readonly string[]): readonly string[] => {
  const prefix = `${name}/`;
  return pipe(names, Arr.filter(Str.startsWith(prefix)), Arr.map(Str.slice(prefix.length)));
};

const isReference =
  (nested: readonly string[]) =>
  (entry: string): boolean =>
    Str.endsWith(MARKDOWN)(entry) &&
    entry !== SKILL_FILE &&
    !pipe(
      nested,
      Arr.some((directory) => Str.startsWith(`${directory}/`)(entry)),
    );

const readReferences = Effect.fn("readReferences")(function* readReferences(input: {
  readonly skillDirectory: string;
  readonly name: string;
  readonly names: readonly string[];
}) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fileSystem.readDirectory(input.skillDirectory, { recursive: true });
  const nested = nestedDirectories(input.name, input.names);
  const files = pipe(entries, Arr.filter(isReference(nested)), sortedNames);
  return yield* Effect.forEach(
    files,
    (file) =>
      fileSystem
        .readFileString(path.join(input.skillDirectory, file))
        .pipe(Effect.map((text): Reference => ({ file, text }))),
    { concurrency: FILE_CONCURRENCY },
  );
});

const readManifest = (directory: string): Effect.Effect<VersionedPackageJson, BookReadError> =>
  readVersionedPackageJson(directory).pipe(
    Effect.mapError(({ reason }) =>
      BookReadError.make({ directory, reason: `${PACKAGE_JSON_FILE}: ${reason}` }),
    ),
  );

const skillNames = Effect.fn("skillNames")(function* skillNames(skillsDirectory: string) {
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const entries = yield* fileSystem
    .readDirectory(skillsDirectory, { recursive: true })
    .pipe(Effect.orElseSucceed((): readonly string[] => []));
  return pipe(
    entries,
    Arr.filter((entry) => path.basename(entry) === SKILL_FILE),
    Arr.map((entry) => path.dirname(entry)),
    Arr.filter((name) => name !== ROOT_ENTRY),
    sortedNames,
  );
});

const readSkill = Effect.fn("readSkill")(function* readSkill(input: {
  readonly skillsDirectory: string;
  readonly name: string;
  readonly names: readonly string[];
}) {
  const { name, names, skillsDirectory } = input;
  const fileSystem = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const skillDirectory = path.join(skillsDirectory, name);
  const text = yield* fileSystem.readFileString(path.join(skillDirectory, SKILL_FILE));
  const references = yield* readReferences({ skillDirectory, name, names });
  return yield* parseSkill({ name, text, references });
});

const readSkills = Effect.fn("readSkills")(function* readSkills(directory: string) {
  const path = yield* Path.Path;
  const skillsDirectory = path.join(directory, SKILLS_DIRECTORY);
  const names = yield* skillNames(skillsDirectory);
  yield* Effect.filterOrFail(Effect.succeed(names), Arr.isReadonlyArrayNonEmpty, () =>
    NoSkillsError.make({ directory }),
  );
  const skills: readonly Skill[] = yield* Effect.forEach(
    names,
    (name) => readSkill({ skillsDirectory, name, names }),
    { concurrency: FILE_CONCURRENCY },
  );
  return skills;
});

/** @internal */
export const readBook = Effect.fn("readBook")(function* readBook(directory: string) {
  const manifest = yield* readManifest(directory);
  const skills = yield* readSkills(directory);
  const book: Book = {
    name: manifest.name,
    version: manifest.version,
    description: manifest.description ?? "",
    repository: pipe(
      Option.fromNullishOr(manifest.repository),
      Option.map(repositoryText),
      Option.map(repositoryUrl),
    ),
    directory: pipe(Option.fromNullishOr(manifest.repository), Option.flatMap(repositoryDirectory)),
    homepage: Option.fromNullishOr(manifest.homepage),
    skills,
  };
  return book;
});

const skippable =
  (directories: readonly string[]) =>
  (error: NoSkillsError): Effect.Effect<Option.Option<Book>, NoSkillsError> =>
    Bool.match(Arr.isReadonlyArrayNonEmpty(Arr.drop(directories, ONE_DIRECTORY)), {
      onTrue: () => Effect.succeed(Option.none<Book>()),
      onFalse: () => Effect.fail(error),
    });

/** @internal */
export const readBooks = Effect.fn("readBooks")(function* readBooks(
  directories: readonly string[],
) {
  const results = yield* Effect.forEach(
    directories,
    (directory) =>
      readBook(directory).pipe(
        Effect.asSome,
        Effect.catchTag("NoSkillsError", skippable(directories)),
      ),
    { concurrency: READ_CONCURRENCY },
  );
  const books = Arr.getSomes(results);
  yield* Effect.filterOrFail(Effect.succeed(books), Arr.isReadonlyArrayNonEmpty, () =>
    NoSkillsError.make({ directory: Arr.join(directories, ", ") }),
  );
  const skipped = pipe(
    Arr.zip(directories, results),
    Arr.filter(([, result]) => Option.isNone(result)),
    Arr.map(([directory]) => directory),
  );
  return { books, skipped };
});
