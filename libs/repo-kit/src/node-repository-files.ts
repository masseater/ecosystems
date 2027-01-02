import {
  NodeChildProcessSpawner,
  NodeFileSystem,
  NodePath,
  NodeStdio,
} from "@effect/platform-node-shared";
import { NODE_MODULES_DIRECTORY } from "@r_masseater/glossary";
import { ancestors } from "@r_masseater/quinvaro";
import {
  Array as Arr,
  Effect,
  FileSystem,
  Layer,
  Option,
  Stream,
  String as Str,
  pipe,
} from "effect";
import type { PlatformError } from "effect";
import { Digest } from "effect/crypto";
import { ChildProcess, ChildProcessSpawner } from "effect/process";
import { basename, dirname, join, normalize, relative, resolve } from "pathe";

import type { FileStamp } from "./file-stamp.ts";
import { RepositoryFiles } from "./repository-files.ts";

/**
 * @hime5 repo-kit.node-repository-files.node-services
 * @internal
 */
export const nodeServicesLayer = Layer.provideMerge(
  NodeChildProcessSpawner.layer,
  Layer.mergeAll(NodeFileSystem.layer, NodePath.layer, NodeStdio.layer),
);

const noted = (error: PlatformError.PlatformError): Effect.Effect<void> => Effect.logDebug(error);

/** @hime5 repo-kit.node-repository-files.missing-size */
const MISSING_SIZE = 0;

/** @hime5 repo-kit.node-repository-files.milliseconds */
const MILLISECONDS = 1000;

/** @hime5 repo-kit.node-repository-files.generated-pathspec */
const GENERATED_PATHSPEC = ":(attr:linguist-generated)";

/** @hime5 repo-kit.node-repository-files.owned-pathspecs */
const OWNED_PATHSPECS = [":(exclude,attr:linguist-vendored)", ":(exclude,attr:linguist-generated)"];

/** @hime5 repo-kit.node-repository-files.listed-args */
const LISTED_ARGS = [
  "--cached",
  "--others",
  "--exclude-standard",
  `--exclude=${NODE_MODULES_DIRECTORY}/`,
];

/** @hime5 repo-kit.node-repository-files.ignored-args */
const IGNORED_ARGS = ["--others", "--ignored", "--exclude-standard"];

/** @hime5 repo-kit.node-repository-files.tracked-args */
const TRACKED_ARGS = ["--cached"];

/** @hime5 repo-kit.node-repository-files.staged-args */
const STAGED_ARGS = ["--stage"];

/** @hime5 repo-kit.node-repository-files.history-args */
const HISTORY_ARGS = [
  "log",
  "--max-count=300",
  "--no-merges",
  "--format=%n%h %as %s",
  "--name-only",
];

/** @hime5 repo-kit.node-repository-files.symlink-mode-prefix */
const SYMLINK_MODE_PREFIX = "120000 ";

/** @hime5 repo-kit.node-repository-files.tab */
const TAB = "\t";

/** @hime5 repo-kit.node-repository-files.record-separator-count */
const RECORD_SEPARATOR_COUNT = 1;

/** @hime5 repo-kit.node-repository-files.success */
const SUCCESS = 0;

/** @hime5 repo-kit.node-repository-files.no-ignored-path */
const NO_IGNORED_PATH = 1;

/** @hime5 repo-kit.node-repository-files.git-directory */
const GIT_DIRECTORY = ".git";

/** @hime5 repo-kit.node-repository-files.git-answer */
interface GitAnswer {
  readonly code: number;
  readonly text: string;
  readonly reason: string;
}

type GitRequest<Answer> = (
  root: string,
  args: readonly string[],
  input?: string,
) => Effect.Effect<Answer>;

/** @hime5 repo-kit.node-repository-files.no-exit-code */
const NO_EXIT_CODE = -1;

/** @hime5 repo-kit.node-repository-files.git-answers */
const gitAnswers = Effect.gen(function* gitAnswers() {
  const spawner = yield* ChildProcessSpawner.ChildProcessSpawner;
  const gitAnswer: GitRequest<GitAnswer> = Effect.fn(
    function* gitAnswer(root, args, input) {
      const handle = yield* ChildProcess.make("git", args, {
        cwd: root,
        stdin: Option.match(Option.fromUndefinedOr(input), {
          onNone: (): "ignore" => "ignore",
          onSome: (text) => Stream.make(new TextEncoder().encode(text)),
        }),
      });
      const [text, reason] = yield* Effect.all(
        [
          handle.stdout.pipe(Stream.decodeText(), Stream.mkString),
          handle.stderr.pipe(Stream.decodeText(), Stream.mkString),
        ],
        { concurrency: "unbounded" },
      );
      return { code: yield* handle.exitCode, text, reason };
    },
    Effect.scoped,
    Effect.provideService(ChildProcessSpawner.ChildProcessSpawner, spawner),
    Effect.match({
      onFailure: ({ message }) => ({ code: NO_EXIT_CODE, text: "", reason: message }),
      onSuccess: (answer) => answer,
    }),
  );
  return gitAnswer;
});

const textOf = ({ code, text }: GitAnswer): Option.Option<string> =>
  Option.liftPredicate(text, () => code === SUCCESS);

const pathsIn = (text: string, separator: string): readonly string[] =>
  pipe(Str.split(text, separator), Arr.filter(Str.isNonEmpty));

/** @hime5 repo-kit.node-repository-files.git-listings */
const gitListings = Effect.gen(function* gitListings() {
  const fs = yield* FileSystem.FileSystem;
  const gitAnswer = yield* gitAnswers;
  const isRepository = (directory: string): Effect.Effect<boolean> =>
    fs.exists(join(directory, GIT_DIRECTORY)).pipe(
      Effect.tapError(noted),
      Effect.orElseSucceed(() => false),
    );
  const insideRepository = Effect.fn(function* insideRepository(root: string) {
    const directory = resolve(root);
    const above = yield* Effect.filter(
      pipe([directory, ...ancestors(directory)], Arr.filter(Str.isNonEmpty)),
      isRepository,
    );
    return Arr.isReadonlyArrayNonEmpty(above);
  });
  const listed: GitRequest<readonly string[]> = Effect.fn(function* listed(root, args) {
    const answer = yield* gitAnswer(root, args);
    if (answer.code === SUCCESS) {
      return pathsIn(answer.text, "\0");
    }
    if (!(yield* insideRepository(root))) {
      return [];
    }
    return yield* Effect.die(`git ${Arr.join(args, " ")} in ${root}: ${answer.reason}`);
  });
  return { insideRepository, listed };
});

const gitTextOrEmptyOf =
  (gitAnswer: GitRequest<GitAnswer>, insideRepository: (root: string) => Effect.Effect<boolean>) =>
  (
    root: string,
    args: readonly string[],
    isEmpty: Effect.Effect<boolean>,
  ): Effect.Effect<Option.Option<string>> =>
    gitAnswer(root, args).pipe(
      Effect.flatMap((answer) => {
        if (answer.code === SUCCESS) {
          return Effect.succeedSome(answer.text);
        }
        return insideRepository(root).pipe(
          Effect.flatMap((inside) => {
            if (!inside) {
              return Effect.succeedNone;
            }
            return isEmpty.pipe(
              Effect.flatMap((empty) => {
                if (empty) {
                  return Effect.succeedNone;
                }
                return Effect.die(`git ${Arr.join(args, " ")} in ${root}: ${answer.reason}`);
              }),
            );
          }),
        );
      }),
    );

const gitWorksOf =
  (gitAnswer: GitRequest<GitAnswer>) =>
  (root: string): Effect.Effect<boolean> =>
    gitAnswer(root, ["rev-parse", "--git-dir"]).pipe(Effect.map(({ code }) => code === SUCCESS));

const gitHasCommitOf =
  (gitAnswer: GitRequest<GitAnswer>) =>
  (root: string, revision: string): Effect.Effect<boolean> =>
    gitAnswer(root, ["rev-parse", "--verify", `${revision}^{commit}`]).pipe(
      Effect.map(({ code }) => code === SUCCESS),
    );

const headCommitOf = Effect.fn(function* headCommitOf(
  gitAnswer: GitRequest<GitAnswer>,
  root: string,
) {
  const works = yield* gitWorksOf(gitAnswer)(root);
  if (!works) {
    return Option.none<boolean>();
  }
  const head = yield* gitHasCommitOf(gitAnswer)(root, "HEAD");
  return Option.some(head);
});

const commitMessagesEmptyOf =
  (gitAnswer: GitRequest<GitAnswer>) =>
  (root: string, revision: string): Effect.Effect<boolean> =>
    headCommitOf(gitAnswer, root).pipe(
      Effect.flatMap(
        Option.match({
          onNone: () => Effect.succeed(false),
          onSome: (head) => {
            if (!head) {
              return Effect.succeed(true);
            }
            if (revision === "HEAD") {
              return Effect.succeed(false);
            }
            return gitHasCommitOf(gitAnswer)(root, revision).pipe(Effect.map((has) => !has));
          },
        }),
      ),
    );

const historyEmptyOf =
  (gitAnswer: GitRequest<GitAnswer>) =>
  (root: string): Effect.Effect<boolean> =>
    commitMessagesEmptyOf(gitAnswer)(root, "HEAD");

const ignoredPathsOf =
  (
    gitAnswer: GitRequest<GitAnswer>,
    insideRepository: (root: string) => Effect.Effect<boolean>,
  ): RepositoryFiles["Service"]["ignoredPaths"] =>
  (root, paths) =>
    gitAnswer(root, ["check-ignore", "-z", "--stdin"], Arr.join(paths, "\0")).pipe(
      Effect.flatMap((answer) => {
        if (answer.code === SUCCESS || answer.code === NO_IGNORED_PATH) {
          return Effect.succeed(pathsIn(answer.text, "\0"));
        }
        return insideRepository(root).pipe(
          Effect.flatMap((inside) => {
            if (inside) {
              return Effect.die(`git check-ignore -z --stdin in ${root}: ${answer.reason}`);
            }
            return Effect.succeed(pathsIn(answer.text, "\0"));
          }),
        );
      }),
    );

const linkName = (entry: string): readonly string[] => {
  if (!Str.startsWith(SYMLINK_MODE_PREFIX)(entry)) {
    return [];
  }
  return pipe(
    Str.indexOf(TAB)(entry),
    Option.map((tab) => Str.slice(tab + TAB.length)(entry)),
    Option.filter(Str.isNonEmpty),
    Option.toArray,
  );
};

type CacheOperations = Pick<
  typeof RepositoryFiles.Service,
  "walkDirectory" | "writeFile" | "removeFile" | "hash" | "hashFile"
>;

/** @hime5 repo-kit.node-repository-files.encoder */
const encoder = new TextEncoder();

const cacheOperations = (
  fs: FileSystem.FileSystem,
  digest: Digest.Digest["Service"],
): CacheOperations => ({
  walkDirectory: (directory) =>
    fs.readDirectory(directory, { recursive: true }).pipe(
      Effect.map(Arr.map((file) => normalize(file))),
      Effect.tapError(noted),
      Effect.orElseSucceed((): readonly string[] => []),
    ),
  writeFile: (file, text) =>
    fs
      .makeDirectory(dirname(file), { recursive: true })
      .pipe(Effect.andThen(fs.writeFileString(file, text)), Effect.ignore({ log: "Debug" })),
  removeFile: (file) => fs.remove(file, { force: true }).pipe(Effect.ignore({ log: "Debug" })),
  hash: (text) => digest.digestHex(Digest.sha256, encoder.encode(text)),
  hashFile: (file) =>
    fs.readFile(file).pipe(
      Effect.flatMap((bytes) => digest.digestHex(Digest.sha256, bytes)),
      Effect.tapError(noted),
      Effect.option,
    ),
});

type StatOperations = Pick<RepositoryFiles["Service"], "isDirectory" | "stamp" | "fileSize">;

const statOperations = (fs: FileSystem.FileSystem): StatOperations => ({
  isDirectory: (file) =>
    fs.stat(file).pipe(
      Effect.map((info) => info.type === "Directory"),
      Effect.tapError(noted),
      Effect.option,
    ),
  stamp: (file) =>
    fs.stat(file).pipe(
      Effect.map((info): FileStamp => ({
        modified: Option.match(info.mtime, {
          onNone: () => MISSING_SIZE,
          onSome: (date) => date.getTime(),
        }),
        size: Number(info.size),
        inode: Option.match(info.ino, { onNone: () => "", onSome: String }),
      })),
      Effect.tapError(noted),
      Effect.option,
    ),
  fileSize: (file) =>
    fs.stat(file).pipe(
      Effect.map((info) => Number(info.size)),
      Effect.tapError(noted),
      Effect.orElseSucceed(() => MISSING_SIZE),
    ),
});

const gitFiles =
  (listed: GitRequest<readonly string[]>): GitRequest<readonly string[]> =>
  (root, args) =>
    listed(root, ["ls-files", "-z", ...args]);

const gitHistory = (
  gitText: GitRequest<Option.Option<string>>,
  gitTextOrEmpty: (
    root: string,
    args: readonly string[],
    isEmpty: Effect.Effect<boolean>,
  ) => Effect.Effect<Option.Option<string>>,
  commitMessagesEmpty: (root: string, revision: string) => Effect.Effect<boolean>,
): Pick<RepositoryFiles["Service"], "commitMessages" | "committedAt"> => ({
  commitMessages: (root, revision) =>
    gitTextOrEmpty(
      root,
      ["log", `${revision}..HEAD`, "--format=%B%x00"],
      commitMessagesEmpty(root, revision),
    ).pipe(
      Effect.map(
        Option.match({
          onNone: (): readonly string[] => [],
          onSome: (text) =>
            pipe(
              text,
              Str.replaceAll("\0\n", "\0"),
              Str.split("\0"),
              Arr.dropRight(RECORD_SEPARATOR_COUNT),
            ),
        }),
      ),
    ),
  committedAt: (root, name) =>
    gitText(root, ["log", "-1", "--format=%ct", "HEAD", "--", `:(literal)${name}`]).pipe(
      Effect.map(Option.map(Str.trim)),
      Effect.map(Option.filter(Str.isNonEmpty)),
      Effect.map(Option.map((seconds) => Number(seconds) * MILLISECONDS)),
    ),
});

const gitOperations = (
  listed: GitRequest<readonly string[]>,
  gitText: GitRequest<Option.Option<string>>,
  history: RepositoryFiles["Service"]["history"],
): Pick<
  RepositoryFiles["Service"],
  | "changedFiles"
  | "ignoredFiles"
  | "linkedFiles"
  | "listedFiles"
  | "matchingFiles"
  | "mergeBase"
  | "originUrl"
  | "history"
  | "ownedFiles"
  | "readAtRevision"
  | "trackedFiles"
> => {
  const files = gitFiles(listed);
  return {
    listedFiles: (root) => files(root, LISTED_ARGS),
    ownedFiles: (root) => files(root, [...LISTED_ARGS, "--", ...OWNED_PATHSPECS]),
    linkedFiles: (root) => files(root, STAGED_ARGS).pipe(Effect.map(Arr.flatMap(linkName))),
    mergeBase: (root, revision) =>
      gitText(root, ["merge-base", "HEAD", revision]).pipe(
        Effect.map(Option.map(Str.trim)),
        Effect.map(Option.filter(Str.isNonEmpty)),
      ),
    originUrl: (root) =>
      gitText(root, ["config", "--get", "remote.origin.url"]).pipe(
        Effect.map(Option.map(Str.trim)),
        Effect.map(Option.filter(Str.isNonEmpty)),
      ),
    history,
    changedFiles: (root, revision) =>
      listed(root, ["diff", "--name-only", "--no-renames", "-z", revision]),
    readAtRevision: (root, revision, name) => gitText(root, ["show", `${revision}:${name}`]),
    matchingFiles: (root, pathspecs) => files(root, [...LISTED_ARGS, "--", ...pathspecs]),
    trackedFiles: (root, pathspecs) => files(root, [...TRACKED_ARGS, "--", ...pathspecs]),
    ignoredFiles: (root, pathspecs) => files(root, [...IGNORED_ARGS, "--", ...pathspecs]),
  };
};

/** @hime5 repo-kit.node-repository-files.git-files */
const gitRepository = Effect.gen(function* gitRepository() {
  const gitAnswer = yield* gitAnswers;
  const { insideRepository, listed } = yield* gitListings;
  const gitText: GitRequest<Option.Option<string>> = (root, args) =>
    gitAnswer(root, args).pipe(Effect.map(textOf));
  const gitTextOrEmpty = gitTextOrEmptyOf(gitAnswer, insideRepository);
  const history: RepositoryFiles["Service"]["history"] = (root) =>
    gitTextOrEmpty(root, HISTORY_ARGS, historyEmptyOf(gitAnswer)(root)).pipe(
      Effect.map(Option.getOrElse(() => "")),
    );
  const generatedFiles: RepositoryFiles["Service"]["generatedFiles"] = (root) =>
    gitFiles(listed)(root, ["--", GENERATED_PATHSPEC]).pipe(
      Effect.map(Arr.map((file) => join(root, file))),
    );
  const ignoredPaths = ignoredPathsOf(gitAnswer, insideRepository);
  return {
    generatedFiles,
    ignoredPaths,
    ...gitOperations(listed, gitText, history),
    ...gitHistory(gitText, gitTextOrEmpty, commitMessagesEmptyOf(gitAnswer)),
    gitOutput: gitText,
  };
});

/** @hime5 repo-kit.node-repository-files.node */
export const nodeRepositoryFiles = Layer.effect(
  RepositoryFiles,
  Effect.gen(function* nodeRepositoryFiles() {
    const fs = yield* FileSystem.FileSystem;
    const digest = yield* Digest.Digest;
    const git = yield* gitRepository;
    return RepositoryFiles.of({
      ...git,
      readLink: (file) => fs.readLink(file).pipe(Effect.tapError(noted), Effect.option),
      readFile: (file) => fs.readFileString(file).pipe(Effect.tapError(noted), Effect.option),
      exists: (file) =>
        fs.exists(file).pipe(
          Effect.tapError(noted),
          Effect.orElseSucceed(() => false),
        ),
      realPath: (file) =>
        fs.realPath(file).pipe(
          Effect.map(normalize),
          Effect.tapError(noted),
          Effect.orElseSucceed(() => file),
        ),
      readDirectory: (directory) =>
        fs.readDirectory(directory).pipe(
          Effect.tapError(noted),
          Effect.orElseSucceed((): readonly string[] => []),
        ),
      ...cacheOperations(fs, digest),
      ...statOperations(fs),
      join,
      resolve,
      relative,
      dirname,
      basename,
    });
  }),
).pipe(Layer.provide(nodeServicesLayer), Layer.provide(Digest.layerWebCrypto));
