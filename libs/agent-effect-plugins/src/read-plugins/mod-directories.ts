import { Array as Arr, Option, Schema, String as Str, pipe } from "effect";

/** @hime5 agent-effect-plugins.mod-directories.modules */
const Modules = Schema.String.pipe(Schema.Array, Schema.optional);

/** @hime5 agent-effect-plugins.mod-directories.hooks-file-schema */
const HooksFile = Schema.fromJsonString(Schema.Struct({ modules: Modules }));

const decodeHooks = Schema.decodeUnknownOption(HooksFile);

/** @hime5 agent-effect-plugins.mod-directories.parent */
const PARENT = 1;

const directoryOf = (module: string): string => {
  const parts = pipe(
    Str.split(`hooks/${module}`, "/"),
    Arr.filter((part) => part !== "" && part !== "."),
  );
  return `${Arr.join(Arr.dropRight(parts, PARENT), "/")}/`;
};

/** @stability unstable */
export const modDirectoriesOf = (hooks: string): readonly string[] =>
  pipe(
    decodeHooks(hooks),
    Option.flatMap(({ modules }) => Option.fromNullishOr(modules)),
    Option.getOrElse((): readonly string[] => []),
    Arr.map(directoryOf),
    Arr.dedupe,
  );
