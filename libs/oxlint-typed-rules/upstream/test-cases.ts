import { Array as Arr } from "effect";
import type { RuleTester } from "vite-plus/lint/plugins-dev";

import { toJson } from "@r_masseater/masseater-utils/text";

const identity = ({
  code,
  filename,
  options,
  settings,
  languageOptions,
}: RuleTester.ValidTestCase): string =>
  toJson({ code, filename, options, settings, languageOptions });

export const distinct = <Case extends RuleTester.ValidTestCase>(cases: readonly Case[]): Case[] =>
  Arr.dedupeWith(cases, (left, right) => identity(left) === identity(right));
