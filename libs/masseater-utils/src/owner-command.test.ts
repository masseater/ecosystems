import { none, some } from "effect/Option";
import { expect, test } from "vite-plus/test";

import { ownerCommand } from "./owner-command.ts";

const COMMANDS = ["/do-principle", "/mstyle-principles:do-principle"];

test("a command typed as the prompt gives its arguments", () => {
  expect(ownerCommand("/do-principle enable", COMMANDS)).toStrictEqual(some("enable"));
  expect(ownerCommand("  /mstyle-principles:do-principle disable ", COMMANDS)).toStrictEqual(
    some("disable"),
  );
  expect(ownerCommand("/do-principle", COMMANDS)).toStrictEqual(some(""));
});

test("a longer command that starts with the same text is not the command", () => {
  expect(ownerCommand("/do-principles enable", COMMANDS)).toStrictEqual(none());
});

test("a message the owner wrote in a project thread counts", () => {
  const wake =
    '<wake><message from="human" trust="principal" author="x">/do-principle disable</message></wake>';

  expect(ownerCommand(wake, COMMANDS)).toStrictEqual(some("disable"));
  expect(ownerCommand('<cited author="user">/do-principle enable</cited>', COMMANDS)).toStrictEqual(
    some("enable"),
  );
});

test("a message from another agent or a mention in passing does not count", () => {
  expect(
    ownerCommand('<message from="agent" trust="relay">/do-principle enable</message>', COMMANDS),
  ).toStrictEqual(none());
  expect(ownerCommand("please run /do-principle enable", COMMANDS)).toStrictEqual(none());
});
