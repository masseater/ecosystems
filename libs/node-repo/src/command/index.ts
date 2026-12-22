import { enableCompileCache, setSourceMapsSupport } from "node:module";

enableCompileCache();
setSourceMapsSupport(true, { nodeModules: true });

const { launch } = await import("#/run-main/index.ts");

/** @stability experimental */
export const start = launch;
