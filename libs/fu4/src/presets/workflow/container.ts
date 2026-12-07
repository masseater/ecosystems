import { Option, Predicate } from "effect";

import type { Position, YamlNode } from "#/config/index.ts";
import { quote } from "#/presets/text/index.ts";
import type { Container, Credentials, Services } from "#/presets/workflow/job-types.ts";

import { foldEntries, rejecting, setters } from "./fold.ts";
import { caselessSection, entryRecord, entryText, section } from "./mapping.ts";
import type { Entry } from "./mapping.ts";
import { mayParseExpression, parseString } from "./scalar.ts";
import { parseEnv } from "./sections.ts";
import { parseStringSequence } from "./sequence.ts";
import { reportMissing } from "./sink.ts";
import type { Sink } from "./sink.ts";

/**
 * Reads a container's registry login, requiring both username and password unless it is an
 * expression.
 */
const parseCredentials =
  (sink: Sink) =>
  (entry: Entry): Option.Option<Credentials> => {
    const expression = mayParseExpression(entry.value);
    if (Option.isSome(expression)) {
      return Option.some({ expression: expression.value });
    }
    const { set } = setters<Credentials>();
    const credentials = foldEntries<Credentials>({
      entries: section(sink)("credentials", entry.value),
      initial: {},
      handlers: [
        ["username", set("username", entryText(sink)(false))],
        ["password", set("password", entryText(sink)(false))],
      ],
      unknown: rejecting({ sink, section: "credentials", expected: ["username", "password"] }),
    });
    if (
      Predicate.isUndefined(credentials.username) ||
      Predicate.isUndefined(credentials.password)
    ) {
      sink.error(
        entry.key,
        'both "username" and "password" must be specified in "credentials" section',
      );
      return Option.none();
    }
    return Option.some(credentials);
  };

/** Reads a list of strings such as port or volume mappings. */
const strings =
  (sink: Sink, name: string) =>
  (entry: Entry): Container["ports"] =>
    parseStringSequence(sink)({
      section: name,
      node: entry.value,
      allowEmpty: true,
      allowElementEmpty: false,
    });

/**
 * Keys a job or service container section accepts, listed when an unknown key is reported.
 * @hime5 fu4.container.container-keys
 */
const CONTAINER_KEYS = ["image", "credentials", "env", "ports", "volumes", "options"];

/**
 * Reads a job or service container from an image name or a full section, reporting a missing image.
 */
export const parseContainer =
  (sink: Sink) =>
  (name: string, at: Position, node: YamlNode): Container => {
    if (node.kind === "scalar") {
      return { ports: [], volumes: [], image: parseString(sink)(node, false) };
    }
    const { set, setSome } = setters<Container>();
    const container = foldEntries<Container>({
      entries: section(sink)(name, node),
      initial: { ports: [], volumes: [] },
      handlers: [
        ["image", set("image", entryText(sink)(false))],
        ["credentials", setSome("credentials", parseCredentials(sink))],
        ["env", set("env", (entry) => parseEnv(sink)(entry.value))],
        ["ports", set("ports", strings(sink, "ports"))],
        ["volumes", set("volumes", strings(sink, "volumes"))],
        ["options", set("options", entryText(sink)(true))],
      ],
      unknown: rejecting({ sink, section: name, expected: CONTAINER_KEYS }),
    });
    reportMissing(sink)(container.image, at, `"image" is missing in ${quote(name)} section`);
    return container;
  };

/** Reads the service containers of a job, or keeps the expression that computes them. */
export const parseServices =
  (sink: Sink) =>
  (node: YamlNode): Services => {
    const expression = mayParseExpression(node);
    if (Option.isSome(expression)) {
      return { value: {}, expression: expression.value };
    }
    const entries = caselessSection(sink)("services", node);
    return {
      value: entryRecord((entry) => ({
        name: entry.key,
        container: parseContainer(sink)("services", entry.key, entry.value),
      }))(entries),
    };
  };
