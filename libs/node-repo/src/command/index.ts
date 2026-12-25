import { enableCompileCache, setSourceMapsSupport } from "node:module";

enableCompileCache();

const { launch } = await import("#/run-main/index.ts");

setSourceMapsSupport(true, { nodeModules: true });

/** @stability experimental */
export const start = launch;
