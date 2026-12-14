import { enableCompileCache } from "node:module";

enableCompileCache();

const { runFindHabits } = await import("#/find-habits-command.ts");

runFindHabits();
