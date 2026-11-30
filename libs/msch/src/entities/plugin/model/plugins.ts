import { Array as Arr, Effect, Option, Order, Schema, String as Str, pipe } from "effect";

import { workspaceProjects } from "#/entities/workspace/index.ts";
import { splitFrontmatter } from "#/shared/lib/frontmatter.ts";
import type { Frontmatter } from "#/shared/lib/frontmatter.ts";
import { RepositoryFiles } from "#/shared/lib/repository-files.ts";

const PLUGIN_FILE = ".claude-plugin/plugin.json";
const SKILLS_DIRECTORY = "skills";
const SKILL_FILE = "SKILL.md";
const CONCURRENCY = 16;

const PluginManifest = Schema.fromJsonString(Schema.Struct({ name: Schema.String }));
const decodeManifest = Schema.decodeUnknownOption(PluginManifest);

export interface PluginSkill {
  readonly plugin: string;
  readonly name: string;
  readonly directory: string;
  readonly file: string;
  readonly source: string;
  readonly frontmatter: Frontmatter;
}

export interface Plugin {
  readonly name: string;
  readonly directory: string;
  readonly skills: readonly PluginSkill[];
}

const bySkillName = Order.mapInput(Str.Order, ({ name }: PluginSkill) => name);

const skillIn = Effect.fn("skillIn")(function* skillIn(
  plugin: string,
  skills: string,
  name: string,
) {
  const files = yield* RepositoryFiles;
  const directory = files.join(skills, name);
  const file = files.join(directory, SKILL_FILE);
  const source = yield* files.readFile(file);
  return pipe(
    source,
    Option.flatMap((text) =>
      pipe(
        splitFrontmatter(text),
        Option.map((frontmatter): PluginSkill => ({
          plugin,
          name,
          directory,
          file,
          source: text,
          frontmatter,
        })),
      ),
    ),
  );
});

const pluginAt = Effect.fn("pluginAt")(function* pluginAt(directory: string) {
  const files = yield* RepositoryFiles;
  const manifest = yield* files.readFile(files.join(directory, PLUGIN_FILE));
  const name = pipe(
    manifest,
    Option.flatMap(decodeManifest),
    Option.map((decoded) => decoded.name),
  );
  if (Option.isNone(name)) {
    return Option.none<Plugin>();
  }
  const skills = files.join(directory, SKILLS_DIRECTORY);
  const names = yield* files.readDirectory(skills);
  const found = yield* Effect.forEach(names, (entry) => skillIn(name.value, skills, entry), {
    concurrency: CONCURRENCY,
  });
  return Option.some<Plugin>({
    name: name.value,
    directory,
    skills: Arr.sort(Arr.getSomes(found), bySkillName),
  });
});

/** @internal */
export const pluginsIn = Effect.fn("pluginsIn")(function* pluginsIn(root: string) {
  const files = yield* RepositoryFiles;
  const projects = yield* workspaceProjects(root);
  const found = yield* Effect.forEach(
    projects,
    ({ directory }) => pluginAt(files.join(root, directory)),
    { concurrency: CONCURRENCY },
  );
  return Arr.getSomes(found);
});
