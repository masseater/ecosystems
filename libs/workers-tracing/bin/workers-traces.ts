#!/usr/bin/env node
import { enableCompileCache, setSourceMapsSupport } from "node:module";

enableCompileCache();
setSourceMapsSupport(true, { nodeModules: true });

const { runWorkersTraces } = await import("#/workers-traces-command.ts");

runWorkersTraces();
