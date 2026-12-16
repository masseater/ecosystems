import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

/** @hime5 node-repo.mod-directories.modules */
const Modules = Schema.String.pipe(Schema.Array, Schema.optional);

/** @hime5 node-repo.mod-directories.hooks-file-schema */
const HooksFile = Schema.fromJsonString(Schema.Struct({ modules: Modules }));

const decodeHooks = Schema.decodeUnknownOption(HooksFile);

/** @hime5 node-repo.mod-directories.parent */
const PARENT = 1;

const directoryOf = (module: string): string => {
  const parts = pipe(
    Str.split(`hooks/${module}`, "/"),
    Arr.filter((part) => part !== "" && part !== "."),
  );
  return `${Arr.join(Arr.dropRight(parts, PARENT), "/")}/`;
};

export const modDirectoriesOf = (hooks: string): readonly string[] =>
  pipe(
    decodeHooks(hooks),
    Option.flatMap(({ modules }) => Option.fromNullishOr(modules)),
    Option.getOrElse((): readonly string[] => []),
    Arr.map(directoryOf),
    Arr.dedupe,
  );
