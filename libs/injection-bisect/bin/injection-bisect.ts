#!/usr/bin/env node
import { enableCompileCache, setSourceMapsSupport } from "node:module";

enableCompileCache();
setSourceMapsSupport(true, { nodeModules: true });

const { runInjectionBisect } = await import("#/injection-bisect-command.ts");

runInjectionBisect();
