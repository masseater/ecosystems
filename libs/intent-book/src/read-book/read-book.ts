import { MARKDOWN_EXTENSION, PACKAGE_JSON_FILE, SKILL_FILE } from "@r_masseater/glossary";
import { repositoryUrl } from "@r_masseater/pnpm-files";
import { readVersionedPackageJson } from "@r_masseater/pnpm-files/npm";
import { withoutPrefix } from "@r_masseater/quinvaro";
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

type VersionedPackageJson = Effect.Success<ReturnType<typeof readVersionedPackageJson>>;

const taggedError = Schema.TaggedError;

export class BookReadError extends taggedError<BookReadError, { readonly brand: unique symbol }>()(
  "BookReadError",
  {
    directory: Schema.String,
    reason: Schema.String,
  },
) {}

type Repository = NonNullable<VersionedPackageJson["repository"]>;

/** @hime5 intent-book.read-book.skills-directory */
const SKILLS_DIRECTORY = "skills";

/** @hime5 intent-book.read-book.root-entry */
const ROOT_ENTRY = ".";

/** @hime5 intent-book.read-book.shorthand */
const SHORTHAND = /^(?:github:)?(?<slug>[\w.-]+\/[\w.-]+)$/u;

/** @hime5 intent-book.read-book.file-concurrency */
const FILE_CONCURRENCY = 16;

/** @hime5 intent-book.read-book.read-concurrency */
const READ_CONCURRENCY = 4;

/** @hime5 intent-book.read-book.one-directory */
const ONE_DIRECTORY = 1;

const githubSlug = (value: string): Option.Option<string> =>
  pipe(
    value,
    Str.match(SHORTHAND),
    Option.flatMapNullishOr((found) => found.groups),
    Option.flatMap((groups) => Rec.get(groups, "slug")),
  );

const repositoryUrlOf = (value: string): string =>
  pipe(
    githubSlug(value),
    Option.match({
      onNone: () => repositoryUrl(value),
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
    Str.endsWith(MARKDOWN_EXTENSION)(entry) &&
    entry !== SKILL_FILE &&
    !pipe(
      nested,
      Arr.some((directory) => Str.startsWith(`${directory}/`)(entry)),
    );

const readReferences = Effect.fn(function* readReferences(input: {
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

const skillNames = Effect.fn(function* skillNames(skillsDirectory: string) {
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

const readSkill = Effect.fn(function* readSkill(input: {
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

const readSkills = Effect.fn(function* readSkills(directory: string) {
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

const withoutOwnPackage = (name: string, skill: Skill): Skill => ({
  ...skill,
  requires: pipe(skill.requires, Arr.map(withoutPrefix(`${name}#`))),
});

/** @internal */
export const readBook = Effect.fn(function* readBook(directory: string) {
  const manifest = yield* readManifest(directory);
  const skills = yield* readSkills(directory);
  const book: Book = {
    name: manifest.name,
    version: manifest.version,
    description: manifest.description ?? "",
    repository: pipe(
      Option.fromNullishOr(manifest.repository),
      Option.map(repositoryText),
      Option.map(repositoryUrlOf),
    ),
    directory: pipe(Option.fromNullishOr(manifest.repository), Option.flatMap(repositoryDirectory)),
    homepage: Option.fromNullishOr(manifest.homepage),
    skills: pipe(
      skills,
      Arr.map((skill) => withoutOwnPackage(manifest.name, skill)),
    ),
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
export const readBooks = Effect.fn(function* readBooks(directories: readonly string[]) {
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
