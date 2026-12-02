import path from "node:path";

import { describe, expect, it } from "vite-plus/test";

import { candidatesOf, inPrincipleSession, instruction, touchesPrinciple } from "./principle.ts";

const PRINCIPLE = "/r/libs/msch/PRINCIPLE.md";

const user = (content: unknown): string => JSON.stringify({ type: "user", message: { content } });

describe("touchesPrinciple", () => {
  it("catches file tools on a PRINCIPLE.md", () => {
    expect(touchesPrinciple({ toolName: "Edit", filePath: PRINCIPLE, command: "" })).toBe(true);
    expect(
      touchesPrinciple({ toolName: "Write", filePath: "libs/h56m/PRINCIPLE.md", command: "" }),
    ).toBe(true);
  });

  it("leaves other files alone", () => {
    expect(
      touchesPrinciple({ toolName: "Edit", filePath: "/r/libs/msch/README.md", command: "" }),
    ).toBe(false);
    expect(
      touchesPrinciple({
        toolName: "Edit",
        filePath: "/r/libs/msch/PRINCIPLE.md.bak",
        command: "",
      }),
    ).toBe(false);
  });

  it("catches shell writes but not reads", () => {
    expect(
      touchesPrinciple({ toolName: "Bash", filePath: "", command: `echo x > ${PRINCIPLE}` }),
    ).toBe(true);
    expect(
      touchesPrinciple({ toolName: "Bash", filePath: "", command: `git rm ${PRINCIPLE}` }),
    ).toBe(true);
    expect(touchesPrinciple({ toolName: "Bash", filePath: "", command: `cat ${PRINCIPLE}` })).toBe(
      false,
    );
  });
});

describe("inPrincipleSession", () => {
  it("opens on the slash command the owner typed", () => {
    expect(inPrincipleSession(user("<command-name>/do-principle</command-name>"))).toBe(true);
    expect(
      inPrincipleSession(user([{ type: "text", text: "/mstyle-principles:do-principle msch" }])),
    ).toBe(true);
  });

  it("opens on the owner's message in a project thread", () => {
    const wake =
      '<wake><message from="human" trust="principal" author="x">/do-principle msch</message></wake>';
    expect(inPrincipleSession(user(wake))).toBe(true);
  });

  it("stays closed for tool results and messages that are not the owner's", () => {
    expect(inPrincipleSession(user([{ type: "tool_result", content: "/do-principle" }]))).toBe(
      false,
    );
    expect(
      inPrincipleSession(user('<message from="agent" trust="relay">/do-principle</message>')),
    ).toBe(false);
    expect(
      inPrincipleSession(
        JSON.stringify({ type: "assistant", message: { content: "/do-principle" } }),
      ),
    ).toBe(false);
    expect(inPrincipleSession("")).toBe(false);
  });
});

describe("candidatesOf", () => {
  it("lists PRINCIPLE.md from the nearest directory up to the root", () => {
    expect(candidatesOf("/r", "/r/libs/msch/src/a.ts", path.join, path.relative)).toStrictEqual([
      "/r/libs/msch/src/PRINCIPLE.md",
      "/r/libs/msch/PRINCIPLE.md",
      "/r/libs/PRINCIPLE.md",
      "/r/PRINCIPLE.md",
    ]);
  });

  it("skips files outside the root and the principle itself", () => {
    expect(candidatesOf("/r", "/elsewhere/a.ts", path.join, path.relative)).toStrictEqual([]);
    expect(candidatesOf("/r", PRINCIPLE, path.join, path.relative)).toStrictEqual([]);
  });
});

describe("instruction", () => {
  it("names the file to read", () => {
    expect(instruction(PRINCIPLE)).toContain(PRINCIPLE);
  });
});
