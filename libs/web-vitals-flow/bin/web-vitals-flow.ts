#!/usr/bin/env node
import { enableCompileCache, setSourceMapsSupport } from "node:module";

enableCompileCache();
setSourceMapsSupport(true, { nodeModules: true });

const { runWebVitalsFlow } = await import("#/web-vitals-flow-command.ts");

runWebVitalsFlow();
