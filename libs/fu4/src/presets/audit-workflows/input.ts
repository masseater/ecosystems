import { baseName } from "@r_masseater/path-kit";
import { Option, Result, pipe } from "effect";

import type { InputKind, Source, YamlNode } from "#/config/index.ts";
import type { AuditInput } from "#/presets/audit-workflows/input-model.ts";
import { documentOf } from "#/presets/yamlpath/index.ts";
import type { Document } from "#/presets/yamlpath/index.ts";

import { decodeAction } from "./action-decode.ts";
import { decodeDependabot } from "./dependabot-decode.ts";
import { decodePreCommitConfig, decodePreCommitHooks } from "./pre-commit-decode.ts";
import { decodeWorkflow } from "./workflow-decode.ts";

/** @hime5 fu4.input.pre-commit-hooks-file File name that marks a pre-commit file as a hook definition list rather than a pre-commit config. */
const HOOKS = ".pre-commit-hooks.yaml";

const EMPTY = (): string => "empty input";

/** @hime5 fu4.input.decoded-cache Decoded audit input per parsed source, so every audit rule on the same file shares one decode. */
const cache = new WeakMap<Source, Option.Option<AuditInput>>();

interface Base {
  readonly filename: string;
  readonly path: string;
  readonly source: Source;
  readonly document: Document;
}

type Build = (base: Base) => (node: YamlNode) => Result.Result<AuditInput, string>;

const preCommit: Build = (base) => (node) => {
  if (base.filename === HOOKS) {
    return Result.map(decodePreCommitHooks(node), (model): AuditInput => ({
      ...base,
      kind: "pre-commit-hooks",
      model,
    }));
  }
  return Result.map(decodePreCommitConfig(node), (model): AuditInput => ({
    ...base,
    kind: "pre-commit-config",
    model,
  }));
};

/** @hime5 fu4.input.builders Decoder for each input kind, used to give the audit rules a typed model of the file. */
const BUILDERS: Readonly<Record<InputKind, Build>> = {
  workflow: (base) => (node) =>
    Result.map(decodeWorkflow(node), (model): AuditInput => ({ ...base, kind: "workflow", model })),
  action: (base) => (node) =>
    Result.map(decodeAction(node), (model): AuditInput => ({ ...base, kind: "action", model })),
  dependabot: (base) => (node) =>
    Result.map(decodeDependabot(node), (model): AuditInput => ({
      ...base,
      kind: "dependabot",
      model,
    })),
  "pre-commit": preCommit,
};

const decoded = (
  kind: InputKind,
  path: string,
  source: Source,
): Result.Result<AuditInput, string> =>
  Result.flatMap(documentOf(source), (document) => {
    const build = BUILDERS[kind]({ filename: baseName(path), path, source, document });
    return pipe(Option.fromNullishOr(source.yaml), Result.fromOption(EMPTY), Result.flatMap(build));
  });

export const inputOf =
  (kind: InputKind) =>
  (path: string) =>
  (source: Source): Option.Option<AuditInput> =>
    cache.getOrInsertComputed(source, () => Result.getSuccess(decoded(kind, path, source)));
