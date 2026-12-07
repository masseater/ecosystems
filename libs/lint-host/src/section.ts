import { Array as Arr, Function as Fn, Option, Predicate, pipe } from "effect";

/** How to read a linter's section of the Vite config: its name, default and preparation. */
export interface SectionRequest<Config extends object> {
  readonly name: string;
  readonly fallback: Config;
  readonly prepare?: (section: Config) => Config;
}

/** Reads a linter's section of the Vite config, or its default. */
export const sectionOf = <Config extends object>({
  name,
  fallback,
  prepare = Fn.identity,
}: SectionRequest<Config>): ((config: unknown) => Config) => {
  const hasSection = (value: unknown): value is Readonly<Record<string, Config>> =>
    Predicate.hasProperty(value, name) && Predicate.isObject(value[name]);
  return (config) =>
    pipe(
      Option.liftPredicate(config, hasSection),
      Option.flatMapNullishOr((value) => value[name]),
      Option.map(prepare),
      Option.getOrElse(() => fallback),
    );
};

/** A section that lists files to leave out. */
export interface Ignoring {
  readonly ignores?: readonly string[] | undefined;
}

/** Files a linter reads by default and files it never reads. */
export interface Pathspecs {
  readonly defaults: readonly string[];
  readonly unowned?: readonly string[];
}

/** Builds the git pathspecs of the files a linter reads. */
export const pathspecsOf =
  ({ defaults, unowned = [] }: Pathspecs) =>
  ({
    config,
    patterns = [],
  }: {
    readonly config: Ignoring;
    readonly patterns?: readonly string[];
  }): readonly string[] => [
    ...Arr.match(patterns, { onEmpty: () => defaults, onNonEmpty: Fn.identity }),
    ...unowned,
    ...pipe(
      config.ignores ?? [],
      Arr.map((glob) => `:(glob,exclude)${glob}`),
    ),
  ];
