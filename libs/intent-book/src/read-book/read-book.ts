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

/** Base constructor for the typed errors of reading a book. */
const taggedError = Schema.TaggedError;

export class BookReadError extends taggedError<BookReadError, { readonly brand: unique symbol }>()(
  "BookReadError",
  {
    directory: Schema.String,
    reason: Schema.String,
  },
) {}

/** Repository field of a package manifest, either text or an object with a URL. */
type Repository = NonNullable<VersionedPackageJson["repository"]>;

/**
 * Directory of a package that holds its agent skills.
 * @hime5 intent-book.read-book.skills-directory
 */
const SKILLS_DIRECTORY = "skills";

/**
 * Entry file of each skill directory.
 * @hime5 intent-book.read-book.skill-file
 */
const SKILL_FILE = "SKILL.md";

/**
 * Extension of the reference files a skill includes.
 * @hime5 intent-book.read-book.markdown
 */
const MARKDOWN = ".md";

/**
 * Directory name a skill file at the skills root reports, which is not a skill.
 * @hime5 intent-book.read-book.root-entry
 */
const ROOT_ENTRY = ".";

/**
 * Protocol prefix stripped from git repository URLs.
 * @hime5 intent-book.read-book.git-prefix
 */
const GIT_PREFIX = /^git\+/u;

/**
 * Extension stripped from the end of git repository URLs.
 * @hime5 intent-book.read-book.git-suffix
 */
const GIT_SUFFIX = /\.git$/u;

/**
 * Pattern of a GitHub owner and repository written without a URL.
 * @hime5 intent-book.read-book.shorthand
 */
const SHORTHAND = /^(?:github:)?(?<slug>[\w.-]+\/[\w.-]+)$/u;

/**
 * How many skill files are read at once.
 * @hime5 intent-book.read-book.file-concurrency
 */
const FILE_CONCURRENCY = 16;

/**
 * How many packages are read at once.
 * @hime5 intent-book.read-book.read-concurrency
 */
const READ_CONCURRENCY = 4;

/**
 * Count dropped to tell whether more than one package was asked for, so one without skills can be
 * skipped.
 * @hime5 intent-book.read-book.one-directory
 */
const ONE_DIRECTORY = 1;

/** Reads the owner and repository from GitHub shorthand. */
const githubSlug = (value: string): Option.Option<string> =>
  pipe(
    value,
    Str.match(SHORTHAND),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "slug")),
  );

/** Turns a manifest repository value into a browsable URL. */
const repositoryUrl = (value: string): string =>
  pipe(
    githubSlug(value),
    Option.match({
      onNone: () => pipe(value, Str.replace(GIT_PREFIX, ""), Str.replace(GIT_SUFFIX, "")),
      onSome: (slug) => `https://github.com/${slug}`,
    }),
  );

/** Reads the URL text of a repository field written either way. */
const repositoryText = (repository: Repository): string =>
  Match.value(repository).pipe(
    Match.when(Predicate.isString, (text) => text),
    Match.orElse((described) => described.url),
  );

/** Reads the subdirectory of a monorepo package from its repository field. */
const repositoryDirectory = (repository: Repository): Option.Option<string> =>
  Match.value(repository).pipe(
    Match.when(Predicate.isString, () => Option.none<string>()),
    Match.orElse((described) => Option.fromNullishOr(described.directory)),
  );

/** Sorts names in string order. */
const sortedNames = (names: readonly string[]): readonly string[] =>
  pipe(names, Arr.sortBy(Str.Order));

/** Lists the paths under a directory, relative to it. */
const nestedDirectories = (name: string, names: readonly string[]): readonly string[] => {
  const prefix = `${name}/`;
  return pipe(names, Arr.filter(Str.startsWith(prefix)), Arr.map(Str.slice(prefix.length)));
};

/**
 * Tells whether a file in a skill directory is one of its Markdown references and not part of a
 * nested skill.
 */
const isReference =
  (nested: readonly string[]) =>
  (entry: string): boolean =>
    Str.endsWith(MARKDOWN)(entry) &&
    entry !== SKILL_FILE &&
    !pipe(
      nested,
      Arr.some((directory) => Str.startsWith(`${directory}/`)(entry)),
    );

/** Reads the reference files of one skill in name order, leaving out nested skills. */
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

/** Reads the versioned package manifest of a package, reporting failures as a book read error. */
const readManifest = (directory: string): Effect.Effect<VersionedPackageJson, BookReadError> =>
  readVersionedPackageJson(directory).pipe(
    Effect.mapError(({ reason }) =>
      BookReadError.make({ directory, reason: `${PACKAGE_JSON_FILE}: ${reason}` }),
    ),
  );

/** Lists the skill directories under the skills directory, in name order. */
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

/** Reads and parses one skill with its references. */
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

/** Reads every skill of a package, failing when it has none. */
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

/**
 * Reads a package's manifest metadata and skills into one book.
 * @internal
 */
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

/**
 * Skips a package without skills when several were asked for, and fails when it is the only one.
 */
const skippable =
  (directories: readonly string[]) =>
  (error: NoSkillsError): Effect.Effect<Option.Option<Book>, NoSkillsError> =>
    Bool.match(Arr.isReadonlyArrayNonEmpty(Arr.drop(directories, ONE_DIRECTORY)), {
      onTrue: () => Effect.succeed(Option.none<Book>()),
      onFalse: () => Effect.fail(error),
    });

/**
 * Reads the books of several packages, failing when none of them has skills.
 * @internal
 */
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
