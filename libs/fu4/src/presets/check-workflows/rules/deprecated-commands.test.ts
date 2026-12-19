import { expect, test } from "vite-plus/test";

import { commandsIn } from "./deprecated-commands.ts";

/** @hime5 fu4.test.deprecated-commands.cases */
const CASES: readonly (readonly [string, readonly string[]])[] = [
  ['echo "::set-output name=foo::bar"', ["set-output"]],
  ["echo ::add-path::/opt/bin", ["add-path"]],
  ['echo "::set-env name=a1::b"', []],
  ['echo "::set-output\vname=x::y"', []],
  ["echo ::add-path::\u00A0", ["add-path"]],
  ['echo "::save-state\tname=a_-b::c::set-env name=z::q"', ["save-state"]],
];

test.each(CASES)("finds the commands actionlint finds in %j", (script, expected) => {
  expect(commandsIn(script)).toStrictEqual(expected);
});
