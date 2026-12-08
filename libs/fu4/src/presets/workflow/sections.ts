import { Record as Rec } from "effect";

import type { Position, YamlNode } from "#/config/index.ts";
import { optional } from "#/presets/record/index.ts";
import type { Env, Job } from "#/presets/workflow/job-types.ts";
import type {
  Concurrency,
  Defaults,
  DefaultsRun,
  Environment,
  Permissions,
} from "#/presets/workflow/types.ts";

import { foldEntries, rejecting, setters } from "./fold.ts";
import {
  caselessSection,
  emptyableCaselessSection,
  entryRecord,
  entryText,
  section,
} from "./mapping.ts";
import { parseBool, parseExpression, parseString } from "./scalar.ts";
import { reportEmpty } from "./sequence.ts";
import { reportMissing } from "./sink.ts";
import type { Sink } from "./sink.ts";

/**
 * Reads a permissions section, either one value for every scope or a mapping from scope to access
 * level.
 */
export const parsePermissions =
  (sink: Sink) =>
  (node: YamlNode): Permissions => {
    if (node.kind === "scalar") {
      return { all: parseString(sink)(node, false), scopes: {} };
    }
    const entries = emptyableCaselessSection(sink)("permissions", node);
    return {
      scopes: entryRecord((entry) => ({ name: entry.key, value: entryText(sink)(false)(entry) }))(
        entries,
      ),
    };
  };

/** Reads an env section as variables by name, or as a single expression that yields them. */
export const parseEnv =
  (sink: Sink) =>
  (node: YamlNode): Env => {
    if (node.kind === "scalar") {
      return {
        vars: {},
        ...optional("expression")(parseExpression(sink)(node, 'mapping value for "env" section')),
      };
    }
    return {
      vars: entryRecord((entry) => ({
        name: entry.key,
        value: parseString(sink)(entry.value, true),
      }))(caselessSection(sink)("env", node)),
    };
  };

/**
 * Reads the run mapping under defaults, holding the default shell and working directory of run
 * steps.
 */
const defaultsRun =
  (sink: Sink) =>
  (node: YamlNode): DefaultsRun => {
    const { set } = setters<DefaultsRun>();
    return foldEntries<DefaultsRun>({
      entries: section(sink)("run", node),
      initial: {},
      handlers: [
        ["shell", set("shell", entryText(sink)(false))],
        ["working-directory", set("workingDirectory", entryText(sink)(false))],
      ],
      unknown: rejecting({ sink, section: "run", expected: ["shell", "working-directory"] }),
    });
  };

/** Reads a defaults section and reports it when it lacks the run mapping it must have. */
export const parseDefaults =
  (sink: Sink) =>
  (node: YamlNode): Defaults => {
    const defaults = foldEntries<Defaults>({
      entries: section(sink)("defaults", node),
      initial: {},
      handlers: [
        ["run", setters<Defaults>().set("run", (entry) => defaultsRun(sink)(entry.value))],
      ],
      unknown: rejecting({ sink, section: "defaults", expected: ["run"] }),
    });
    reportMissing(sink)(defaults.run, node, '"defaults" section should have "run" section');
    return defaults;
  };

/**
 * Reads a concurrency section, given as a group name or a mapping with group and
 * cancel-in-progress, and reports a missing group.
 */
export const parseConcurrency =
  (sink: Sink) =>
  (at: Position, node: YamlNode): Concurrency => {
    if (node.kind === "scalar") {
      return { group: parseString(sink)(node, false) };
    }
    const { set, setSome } = setters<Concurrency>();
    const concurrency = foldEntries<Concurrency>({
      entries: section(sink)("concurrency", node),
      initial: {},
      handlers: [
        ["group", set("group", entryText(sink)(false))],
        [
          "cancel-in-progress",
          setSome("cancelInProgress", (entry) => parseBool(sink)(entry.value)),
        ],
      ],
      unknown: rejecting({
        sink,
        section: "concurrency",
        expected: ["group", "cancel-in-progress"],
      }),
    });
    reportMissing(sink)(concurrency.group, at, 'group name is missing in "concurrency" section');
    return concurrency;
  };

/**
 * Reads a job's deployment environment, given as a name or a mapping with name, url and deployment,
 * and reports a missing name.
 */
export const parseEnvironment =
  (sink: Sink) =>
  (at: Position, node: YamlNode): Environment => {
    if (node.kind === "scalar") {
      return { name: parseString(sink)(node, false) };
    }
    const { set, setSome } = setters<Environment>();
    const environment = foldEntries<Environment>({
      entries: section(sink)("environment", node),
      initial: {},
      handlers: [
        ["name", set("name", entryText(sink)(false))],
        ["url", set("url", entryText(sink)(false))],
        ["deployment", setSome("deployment", (entry) => parseBool(sink)(entry.value))],
      ],
      unknown: rejecting({ sink, section: "environment", expected: ["deployment", "name", "url"] }),
    });
    reportMissing(sink)(environment.name, at, 'name is missing in "environment" section');
    return environment;
  };

/** Reads a job's outputs mapping and reports it when it is empty. */
export const parseOutputs =
  (sink: Sink) =>
  (node: YamlNode): Job["outputs"] => {
    const outputs = entryRecord((entry) => parseString(sink)(entry.value, true))(
      caselessSection(sink)("outputs", node),
    );
    if (Rec.isEmptyRecord(outputs)) {
      reportEmpty(sink)("outputs", node);
    }
    return outputs;
  };
