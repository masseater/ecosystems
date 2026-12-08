import { Option } from "effect";

import type { Position, YamlNode } from "#/config/index.ts";
import type { CallValue, Runner, Snapshot } from "#/presets/workflow/job-types.ts";
import type { Text } from "#/presets/yaml/index.ts";

import { foldEntries, rejecting, setters } from "./fold.ts";
import type { Handler } from "./fold.ts";
import { caselessSection, entryRecord, entryText, section } from "./mapping.ts";
import { mayParseExpression, parseString } from "./scalar.ts";
import { parseStringOrSequence } from "./sequence.ts";
import { reportMissing } from "./sink.ts";
import type { Sink } from "./sink.ts";

/** Reads runner labels from a string or a list. */
const labels =
  (sink: Sink) =>
  (name: string, node: YamlNode): readonly Text[] =>
    parseStringOrSequence(sink)({
      section: name,
      node,
      allowEmpty: false,
      allowElementEmpty: false,
    });

/** Reads the labels key of a runs-on section, keeping an expression when one is given. */
const labelsHandler =
  (sink: Sink): Handler<Runner> =>
  (state, entry) =>
    Option.match(mayParseExpression(entry.value), {
      onSome: (expression): Runner => ({ ...state, labelsExpression: expression }),
      onNone: (): Runner => ({ ...state, labels: labels(sink)("labels", entry.value) }),
    });

/** Reads which runners a job may run on, from labels, a group or an expression. */
export const parseRunsOn =
  (sink: Sink) =>
  (node: YamlNode): Runner => {
    const expression = mayParseExpression(node);
    if (Option.isSome(expression)) {
      return { labels: [], labelsExpression: expression.value };
    }
    if (node.kind === "scalar" || node.kind === "sequence") {
      return { labels: labels(sink)("runs-on", node) };
    }
    return foldEntries<Runner>({
      entries: section(sink)("runs-on", node),
      initial: { labels: [] },
      handlers: [
        ["labels", labelsHandler(sink)],
        ["group", setters<Runner>().set("group", entryText(sink)(false))],
      ],
      unknown: rejecting({ sink, section: "runs-on", expected: ["labels", "group"] }),
    });
  };

/** Reads a snapshot section given as a mapping, requiring its image name. */
const snapshotMapping =
  (sink: Sink) =>
  (at: Position, node: YamlNode): Snapshot => {
    const { set } = setters<Snapshot>();
    const snapshot = foldEntries<Snapshot>({
      entries: section(sink)("on", node),
      initial: {},
      handlers: [
        ["image-name", set("imageName", entryText(sink)(false))],
        ["version", set("version", entryText(sink)(false))],
        ["if", set("condition", entryText(sink)(false))],
      ],
      unknown: rejecting({ sink, section: "snapshot", expected: ["image-name", "version", "if"] }),
    });
    reportMissing(sink)(
      snapshot.imageName,
      at,
      '"snapshot" section must have "image-name" configuration',
    );
    return snapshot;
  };

/** Reads the custom image a job saves its runner as, given as a name or a mapping. */
export const parseSnapshot =
  (sink: Sink) =>
  (at: Position, node: YamlNode): Option.Option<Snapshot> => {
    if (node.kind === "scalar") {
      return Option.some({ imageName: parseString(sink)(node, false) });
    }
    if (node.kind === "mapping") {
      return Option.some(snapshotMapping(sink)(at, node));
    }
    sink.error(
      node,
      `"snapshot" section value must be string or mapping but found ${node.kind} node`,
    );
    return Option.none();
  };

/** Reads the inputs or secrets passed to a reusable workflow. */
export const parseCallValues =
  (sink: Sink) =>
  (name: string, node: YamlNode): Readonly<Record<string, CallValue>> =>
    entryRecord((entry): CallValue => ({
      name: entry.key,
      value: parseString(sink)(entry.value, true),
    }))(caselessSection(sink)(name, node));
