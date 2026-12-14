import { enableCompileCache } from "node:module";

enableCompileCache();

const { runMain } = await import("@r_masseater/node-repo/node-main");
const { codegen } = await import("#/desktop-codegen.ts");

runMain("codegen")(codegen);
