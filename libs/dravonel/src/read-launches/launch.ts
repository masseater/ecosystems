import { baseName } from "@r_masseater/quinvaro";
import { Array as Arr, Option, String as Str, pipe } from "effect";

import { isEnvironmentAssignment, isShellAssignment } from "./assignment.ts";
import { afterOptions, hasLetter, optionValue, valued } from "./options.ts";
import type { Valued } from "./options.ts";
import type { Program, Start } from "./simple.ts";

/** @hime5 dravonel.launch.next */
const NEXT = 1;
/** @hime5 dravonel.launch.top-level */
const TOP_LEVEL = 0;
/** @hime5 dravonel.launch.argument-feeder */
const ARGUMENT_FEEDER = "xargs";
/** @hime5 dravonel.launch.asker */
const ASKER = "command";

/** @hime5 dravonel.launch.empties-environment */
const EMPTIES_ENVIRONMENT = "-";

/** @hime5 dravonel.launch.wrapper */
interface Wrapper {
  readonly taking: Valued;
  readonly operands: number;
  readonly setsVariables: boolean;
}

const wrapper = (taking: Valued = valued(), operands = TOP_LEVEL): Wrapper => ({
  taking,
  operands,
  setsVariables: false,
});

const environment = (taking: Valued): Wrapper => ({ ...wrapper(taking), setsVariables: true });

/** @hime5 dravonel.launch.wrappers */
const WRAPPERS: ReadonlyMap<string, Wrapper> = new Map([
  ["env", environment(valued("uCSa", ["unset", "chdir", "split-string", "argv0"]))],
  [ASKER, wrapper()],
  ["builtin", wrapper()],
  ["busybox", wrapper()],
  ["chroot", wrapper(valued("", ["groups", "userspec"]), NEXT)],
  ["chrt", wrapper(valued("TPD", ["sched-runtime", "sched-period", "sched-deadline"]), NEXT)],
  ["exec", wrapper(valued("a"))],
  ["flock", wrapper(valued("wE", ["timeout", "wait", "conflict-exit-code"]), NEXT)],
  ["ionice", wrapper(valued("cn", ["class", "classdata"]))],
  ["nice", wrapper(valued("n", ["adjustment"]))],
  ["nohup", wrapper()],
  ["prlimit", wrapper()],
  [
    "setpriv",
    wrapper(
      valued("", [
        "ambient-caps",
        "apparmor-profile",
        "bounding-set",
        "egid",
        "euid",
        "groups",
        "inh-caps",
        "landlock-access",
        "landlock-rule",
        "pdeathsig",
        "regid",
        "reuid",
        "rgid",
        "ruid",
        "securebits",
        "selinux-label",
      ]),
    ),
  ],
  ["setsid", wrapper()],
  ["stdbuf", wrapper(valued("ioe", ["input", "output", "error"]))],
  ["strace", wrapper(valued("abeEIoOpPsSuUX"))],
  [
    "sudo",
    environment(
      valued("CDghpRrTtUu", [
        "chdir",
        "chroot",
        "close-from",
        "command-timeout",
        "group",
        "host",
        "other-user",
        "prompt",
        "role",
        "type",
        "user",
      ]),
    ),
  ],
  ["doas", environment(valued("uC"))],
  ["taskset", wrapper(valued(), NEXT)],
  ["time", wrapper(valued("fo", ["format", "output"]))],
  ["timeout", wrapper(valued("ks", ["kill-after", "signal"]), NEXT)],
  [
    "unshare",
    wrapper(
      valued("wRSGl", [
        "boottime",
        "load-interp",
        "map-group",
        "map-groups",
        "map-user",
        "map-users",
        "monotonic",
        "propagation",
        "root",
        "setgid",
        "setgroups",
        "setuid",
        "wd",
      ]),
    ),
  ],
  [
    ARGUMENT_FEEDER,
    wrapper(
      valued("adEILnPs", [
        "arg-file",
        "delimiter",
        "max-args",
        "max-chars",
        "max-procs",
        "process-slot-var",
      ]),
    ),
  ],
]);

const isAsked = (name: string, options: readonly string[]): boolean =>
  name === ASKER &&
  pipe(
    options,
    Arr.some((word) => hasLetter("v")(word) || hasLetter("V")(word)),
  );

/** @hime5 dravonel.launch.script-options */
const SCRIPT_OPTIONS: ReadonlyMap<string, Readonly<{ letter: string; name: string }>> = new Map([
  ["env", { letter: "S", name: "split-string" }],
  ["flock", { letter: "c", name: "command" }],
]);

export const quoted = (word: string): string => `'${Str.replaceAll("'", `'\\''`)(word)}'`;

const scriptGiven = (
  words: readonly string[],
  name: string,
  { from, after, operands }: Readonly<{ from: number; after: number; operands: number }>,
): Option.Option<string> =>
  pipe(
    Option.fromNullishOr(SCRIPT_OPTIONS.get(name)),
    Option.flatMap((wanted) =>
      pipe(
        optionValue(words, { from, until: after }, wanted),
        Option.orElse(() => {
          const start = after + operands;
          return optionValue(words, { from: start, until: start + operands }, wanted);
        }),
      ),
    ),
    Option.map((given) =>
      pipe([given.value, ...pipe(words, Arr.drop(given.after), Arr.map(quoted))], Arr.join(" ")),
    ),
  );

/** @hime5 dravonel.launch.reading */
type Reading = Readonly<{ from: number; fed: boolean; isAssignment: (word: string) => boolean }>;

const afterWrapper = (
  words: readonly string[],
  at: number,
  { taking, setsVariables }: Wrapper,
): number => {
  const after = afterOptions(words, at, taking);
  if (setsVariables && words.at(after) === EMPTIES_ENVIRONMENT) {
    return after + NEXT;
  }
  return after;
};

const launchAfter = (
  words: readonly string[],
  { from, fed, isAssignment }: Reading,
): Option.Option<Start> =>
  pipe(
    Arr.findFirstIndex(Arr.drop(words, from), (word) => !isAssignment(word)),
    Option.map((offset) => from + offset),
    Option.flatMap((at) => {
      const name = baseName(words.at(at) ?? "");
      return Option.match(Option.fromNullishOr(WRAPPERS.get(name)), {
        onNone: () => Option.some({ at, fed, script: Option.none() }),
        onSome: (wrapping) => {
          const { operands, setsVariables } = wrapping;
          const after = afterWrapper(words, at + NEXT, wrapping);
          if (isAsked(name, pipe(words, Arr.take(after), Arr.drop(at + NEXT)))) {
            return Option.none();
          }
          const script = scriptGiven(words, name, { from: at + NEXT, after, operands });
          if (Option.isSome(script)) {
            return Option.some({ at: words.length, fed, script });
          }
          return launchAfter(words, {
            from: after + operands,
            fed: fed || name === ARGUMENT_FEEDER,
            isAssignment: pipe(
              Option.liftPredicate(isEnvironmentAssignment, () => setsVariables),
              Option.getOrElse(() => isShellAssignment),
            ),
          });
        },
      });
    }),
  );

export const launchFrom = (words: readonly string[]): Option.Option<Start> =>
  launchAfter(words, { from: TOP_LEVEL, fed: false, isAssignment: isShellAssignment });

const programAt = (words: readonly string[], index: number): Option.Option<Program> =>
  pipe(
    Arr.get(words, index),
    Option.map((first) => ({
      name: baseName(first),
      args: Arr.drop(words, index + NEXT),
    })),
  );

export const programOf = (words: readonly string[]): Option.Option<Program> =>
  pipe(
    launchFrom(words),
    Option.flatMap(({ at }) => programAt(words, at)),
  );
