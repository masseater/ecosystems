import { baseName } from "@r_masseater/quinvaro/path";
import { Option, Result, pipe } from "effect";

import { INPUT_KIND } from "#/config/index.ts";
import type { InputKind, Source, YamlNode } from "#/config/index.ts";
import type { AuditInput } from "#/presets/audit-workflows/input-model.ts";
import { documentOf } from "#/presets/yamlpath/index.ts";
import type { Document } from "#/presets/yamlpath/index.ts";

import { decodeAction } from "./action-decode.ts";
import { decodeDependabot } from "./dependabot-decode.ts";
import { decodePreCommitConfig, decodePreCommitHooks } from "./pre-commit-decode.ts";
import { decodeWorkflow } from "./workflow-decode.ts";

/** @hime5 fu4.input.pre-commit-hooks-file */
const HOOKS = ".pre-commit-hooks.yaml";

const EMPTY = (): string => "empty input";

/** @hime5 fu4.input.decoded-cache */
const cache = new WeakMap<Source, Option.Option<AuditInput>>();

/** @hime5 fu4.input.base */
interface Base {
  readonly filename: string;
  readonly path: string;
  readonly source: Source;
  readonly document: Document;
}

/** @hime5 fu4.input.build */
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

/** @hime5 fu4.input.builders */
const BUILDERS: Readonly<Record<InputKind, Build>> = {
  [INPUT_KIND.workflow]: (base) => (node) =>
    Result.map(decodeWorkflow(node), (model): AuditInput => ({ ...base, kind: "workflow", model })),
  [INPUT_KIND.action]: (base) => (node) =>
    Result.map(decodeAction(node), (model): AuditInput => ({ ...base, kind: "action", model })),
  [INPUT_KIND.dependabot]: (base) => (node) =>
    Result.map(decodeDependabot(node), (model): AuditInput => ({
      ...base,
      kind: "dependabot",
      model,
    })),
  [INPUT_KIND["pre-commit"]]: preCommit,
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
