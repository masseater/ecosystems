import { Option, String as Str, pipe } from "effect";

/** @hime5 fu4.runtime.node-prefix Prefix of the runtime names that GitHub Actions gives to Node.js based actions. */
const NODE = "node";

/** @hime5 fu4.runtime.minimum-node Lowest Node.js major version that GitHub Actions still supports for actions; older versions count as retired. */
const MINIMUM_NODE = 20;

export const isRetiredRuntime = (using: string): boolean =>
  pipe(
    Option.some(using),
    Option.filter(Str.startsWith(NODE)),
    Option.map((runtime) => Number(Str.slice(NODE.length)(runtime))),
    Option.exists((version) => Number.isInteger(version) && version < MINIMUM_NODE),
  );
