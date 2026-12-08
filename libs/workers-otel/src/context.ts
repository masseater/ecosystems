import { AsyncLocalStorage } from "node:async_hooks";

/** Runs a callback inside the async context captured earlier. */
export type RunInContext = <Result>(evaluate: () => Result) => Result;

/** Snapshots the current async context so later callbacks keep the active trace span. */
export const capture = (): RunInContext => {
  const snapshot = AsyncLocalStorage.snapshot();
  return (evaluate) => snapshot(evaluate);
};
