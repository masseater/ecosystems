import type { reportFindings } from "@r_masseater/node-repo/findings";
import { Array as Arr, Match, String as Str, pipe } from "effect";

import type { Region } from "#/document/index.ts";

import type { Detection } from "./detect.ts";

type Finding = Parameters<typeof reportFindings>[0]["findings"][number];

/** @hime5 injection-bisect.findings.probability-digits */
const PROBABILITY_DIGITS = 2;

const regionsOf = (detection: Detection): readonly Region[] =>
  Match.value(detection).pipe(
    Match.when({ status: "injected" }, ({ regions }) => regions),
    Match.orElse(() => []),
  );

const injectedFindingsOf = (
  detection: Detection,
  input: string,
  name: string,
): readonly Finding[] =>
  pipe(
    regionsOf(detection),
    Arr.map(({ start, end, probability }): Finding => ({
      rule: "injection-bisect/injected",
      file: name,
      message: `Prompt injection (probability ${probability.toFixed(PROBABILITY_DIGITS)}): ${Str.slice(start, end)(input)}`,
    })),
  );

const unreadableFindingsOf = ({ unreadable = [] }: Detection): readonly Finding[] =>
  pipe(
    unreadable,
    Arr.map((part): Finding => ({
      rule: "injection-bisect/unreadable",
      file: part.name,
      message: `Not screened: ${part.reason}`,
    })),
  );

export const findingsOf = (
  detection: Detection,
  input: string,
  name: string,
): readonly Finding[] => [
  ...injectedFindingsOf(detection, input, name),
  ...unreadableFindingsOf(detection),
];
