import { commandOf } from "@r_masseater/vpa/run";

import { dependencyRules } from "./index.ts";

/**
 * @hime5 vite-plus-adopt.dependency-rules-command.command
 * @internal
 */
export const command: ReturnType<typeof commandOf> = commandOf(dependencyRules());
