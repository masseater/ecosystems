import { Elysia } from "elysia";
import type { ElysiaConfig } from "elysia";

export { routeHandlers } from "#/route-handlers.ts";

export const tracedElysia = <const Prefix extends string = "">(
  config?: ElysiaConfig<Prefix>,
): Elysia<Prefix> => new Elysia(config);
