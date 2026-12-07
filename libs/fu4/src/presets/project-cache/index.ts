import { Option } from "effect";

import type { Project } from "#/config/index.ts";

/** Values kept per project and key, so work done once for a project is reused by every rule. */
export interface ProjectCache<Value> {
  readonly get: (project: Project) => (key: string) => Option.Option<Value>;
  readonly set: (project: Project) => (key: string, value: Value) => void;
}

/** Creates a cache that forgets a project's values once the project is no longer referenced. */
export const projectCache = <Value>(): ProjectCache<Value> => {
  const cache = new WeakMap<Project, Map<string, Value>>();
  const entriesOf = (project: Project): Map<string, Value> =>
    cache.getOrInsertComputed(project, () => new Map<string, Value>());
  return {
    get: (project) => (key) => Option.fromNullishOr(entriesOf(project).get(key)),
    set: (project) => (key, value) => {
      entriesOf(project).set(key, value);
    },
  };
};
