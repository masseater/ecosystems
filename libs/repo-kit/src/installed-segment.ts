import { NODE_MODULES_DIRECTORY } from "@r_masseater/glossary";
import { String as Str } from "effect";

/** @hime5 repo-kit.installed-segment.installed-segment */
export const INSTALLED_SEGMENT = `/${NODE_MODULES_DIRECTORY}/`;

export const isInstalledPath = (path: string): boolean =>
  Str.includes(INSTALLED_SEGMENT)(`/${path}/`);
