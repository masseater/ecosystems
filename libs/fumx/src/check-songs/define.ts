import type { Plugin, Rule } from "./types.ts";

/** Identity helper that gives a song lint rule its type when written in a plain object. */
export const defineRule = (rule: Rule): Rule => rule;

/** Identity helper that gives a bundle of song lint rules its type. */
export const definePlugin = (plugin: Plugin): Plugin => plugin;
