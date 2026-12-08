import { clsx } from "clsx";
import type { ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Joins conditional class names and resolves conflicting Tailwind utilities so the later one wins.
 */
export const cn = (...inputs: readonly ClassValue[]): string => twMerge(clsx(inputs));
