import { Array as Arr, Option, pipe } from "effect";
import { describe, expect, it } from "vite-plus/test";

import type { WorkspaceSettings } from "#/features/build-workspace-settings/index.ts";

import { repositoryConfig } from "./repository-config.ts";

const WORKSPACE: WorkspaceSettings = {
  lint: { overrides: [], shadcnUi: [], publicEntries: [], deployEntries: [], siteEntries: [] },
  members: [],
  ignoredDirectories: [],
  testProjects: [],
  tasks: { verify: [], native: [] },
  devDependencies: {},
  dependencies: {},
  indexSkill: Option.none(),
};

const config = repositoryConfig({ workspace: WORKSPACE });

describe("repositoryConfig video pages", () => {
  it("relaxes the fixed-canvas rules in video pages and shared blend parts, and nowhere else", () => {
    const relaxed = pipe(
      Option.fromNullishOr(config.lint),
      Option.flatMap(({ overrides }) => Option.fromNullishOr(overrides)),
      Option.toArray,
      Arr.flatten,
      Arr.filter(({ rules }) =>
        pipe(
          Option.fromNullishOr(rules),
          Option.exists((ruleMap) => ruleMap["shadcn/no-inline-styles"] === "off"),
        ),
      ),
      Arr.flatMap(({ files }) => files),
    );
    expect(relaxed).toStrictEqual(["**/pages/video/*.tsx", "**/ui/blend/*.tsx"]);
  });
});
