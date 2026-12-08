import type { Plugin, Rule } from "#/config/index.ts";

/**
 * Identity helper that gives a rule written by a plugin author its type checking without changing
 * it.
 */
export const defineRule = (rule: Rule): Rule => rule;

/** Identity helper that type-checks a plugin bundle of rules as its author writes it. */
export const definePlugin = (plugin: Plugin): Plugin => plugin;
