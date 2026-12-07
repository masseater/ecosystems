import { Option, String as Str, pipe } from "effect";

/**
 * Prefix of the runtime names that GitHub Actions gives to Node.js based actions.
 * @hime5 fu4.runtime.node-prefix
 */
const NODE = "node";

/**
 * Lowest Node.js major version that GitHub Actions still supports for actions; older versions count
 * as retired.
 * @hime5 fu4.runtime.minimum-node
 */
const MINIMUM_NODE = 20;

/**
 * Tells whether an action's declared runtime is a Node.js version GitHub Actions no longer
 * supports.
 */
export const isRetiredRuntime = (using: string): boolean =>
  pipe(
    Option.some(using),
    Option.filter(Str.startsWith(NODE)),
    Option.map((runtime) => Number(Str.slice(NODE.length)(runtime))),
    Option.exists((version) => Number.isInteger(version) && version < MINIMUM_NODE),
  );
