import { describe, expect, it } from "vite-plus/test";

import {
  directoriesAbove,
  inPrincipleSession,
  instruction,
  touchesPrinciple,
} from "./principle.ts";
import type { ToolCall } from "./principle.ts";

const PRINCIPLE = "/r/libs/msch/PRINCIPLE.md";

const user = (content: string): string => `{"type":"user","message":{"content":${content}}}`;

const call = (toolName: string, filePath: string, command = ""): ToolCall => ({
  toolName,
  filePath,
  command,
});

describe("touchesPrinciple", () => {
  it("catches file tools on a PRINCIPLE.md", () => {
    expect(touchesPrinciple(call("Edit", PRINCIPLE))).toBe(true);
    expect(touchesPrinciple(call("Write", "libs/h56m/PRINCIPLE.md"))).toBe(true);
  });

  it("leaves other files alone", () => {
    expect(touchesPrinciple(call("Edit", "/r/libs/msch/README.md"))).toBe(false);
    expect(touchesPrinciple(call("Edit", "/r/libs/msch/PRINCIPLE.md.bak"))).toBe(false);
  });

  it("catches shell writes but not reads", () => {
    expect(touchesPrinciple(call("Bash", "", `echo x > ${PRINCIPLE}`))).toBe(true);
    expect(touchesPrinciple(call("Bash", "", `git rm ${PRINCIPLE}`))).toBe(true);
    expect(touchesPrinciple(call("Bash", "", `cat ${PRINCIPLE}`))).toBe(false);
  });
});

describe("inPrincipleSession", () => {
  it("opens on the slash command the owner typed", () => {
    expect(inPrincipleSession(user(String.raw`"<command-name>/do-principle</command-name>"`))).toBe(
      true,
    );
    expect(
      inPrincipleSession(
        user(String.raw`[{"type":"text","text":"/mstyle-principles:do-principle msch"}]`),
      ),
    ).toBe(true);
  });

  it("opens on the owner's message in a project thread", () => {
    expect(
      inPrincipleSession(
        user(
          String.raw`"<message from=\"human\" trust=\"principal\">/do-principle msch</message>"`,
        ),
      ),
    ).toBe(true);
    expect(
      inPrincipleSession(
        user(String.raw`"<cited author=\"user\" name=\"x\">/do-principle</cited>"`),
      ),
    ).toBe(true);
  });

  it("stays closed for tool results and messages that are not the owner's", () => {
    expect(
      inPrincipleSession(user(String.raw`[{"type":"tool_result","content":"/do-principle"}]`)),
    ).toBe(false);
    expect(
      inPrincipleSession(
        user(String.raw`"<message from=\"agent\" trust=\"relay\">/do-principle</message>"`),
      ),
    ).toBe(false);
    expect(
      inPrincipleSession(String.raw`{"type":"assistant","message":{"content":"/do-principle"}}`),
    ).toBe(false);
    expect(inPrincipleSession("")).toBe(false);
  });
});

describe("directoriesAbove", () => {
  it("lists directories from the nearest up to the root", () => {
    expect(directoriesAbove("libs/msch/src/a.ts")).toStrictEqual([
      ["libs", "msch", "src"],
      ["libs", "msch"],
      ["libs"],
      [],
    ]);
  });

  it("skips files outside the root and the principle itself", () => {
    expect(directoriesAbove("../elsewhere/a.ts")).toStrictEqual([]);
    expect(directoriesAbove("libs/msch/PRINCIPLE.md")).toStrictEqual([]);
  });
});

describe("instruction", () => {
  it("names the file to read", () => {
    expect(instruction(PRINCIPLE)).toContain(PRINCIPLE);
  });
});
