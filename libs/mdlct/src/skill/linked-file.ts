import { joinAll, segments } from "@r_masseater/quinvaro";
import { Array as Arr, Match, Option, String as Str, pipe } from "effect";

/** @hime5 mdlct.linked-file.suffix */
const SUFFIX = /[#?]/u;

/** @hime5 mdlct.linked-file.separator */
const SEPARATOR = "/";

/** @hime5 mdlct.linked-file.parent */
const PARENT = "..";

/** @hime5 mdlct.linked-file.current */
const CURRENT = ".";

const decoded = (segment: string): string =>
  pipe(
    Option.liftThrowable(decodeURIComponent)(segment),
    Option.getOrElse(() => segment),
  );

/** @internal */
export const relativePathOf = (url: string): Option.Option<Arr.NonEmptyReadonlyArray<string>> =>
  pipe(
    Option.liftPredicate(url, (reference) => !URL.canParse(reference)),
    Option.map((reference) => Arr.headNonEmpty(Str.split(reference, SUFFIX))),
    Option.filter((path) => Str.isNonEmpty(path) && !Str.startsWith(SEPARATOR)(path)),
    Option.map((path) => Arr.map(segments(path), decoded)),
  );

const stepInto = (
  directory: Option.Option<readonly string[]>,
  part: string,
): Option.Option<readonly string[]> =>
  Match.value(part).pipe(
    Match.whenOr("", CURRENT, () => directory),
    Match.when(PARENT, () => pipe(directory, Option.flatMap(Arr.init))),
    Match.orElse((name) => pipe(directory, Option.map(Arr.append(name)))),
  );

/** @internal */
export const linkedFile =
  (file: string) =>
  (url: string): Option.Option<string> =>
    pipe(
      relativePathOf(url),
      Option.flatMap((path) => Arr.reduce(path, Arr.init(segments(file)), stepInto)),
      Option.map(joinAll),
    );
