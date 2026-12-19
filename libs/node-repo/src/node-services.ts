import { layer as nodeChildProcessSpawner } from "@effect/platform-node-shared/NodeChildProcessSpawner";
import { layer as nodeFileSystem } from "@effect/platform-node-shared/NodeFileSystem";
import { layer as nodePath } from "@effect/platform-node-shared/NodePath";
import { layer as nodeStdio } from "@effect/platform-node-shared/NodeStdio";
import { layer as nodeTerminal } from "@effect/platform-node-shared/NodeTerminal";
import { Layer } from "effect";

import { tracedSpawner } from "#/process-trace/index.ts";

/**
 * @hime5 node-repo.node-services.layer
 * @internal
 */
export const nodeServicesLayer = Layer.provideMerge(
  tracedSpawner.pipe(Layer.provide(nodeChildProcessSpawner)),
  Layer.mergeAll(nodeFileSystem, nodePath, nodeStdio, nodeTerminal),
);

/** @internal */
export type NodeServices = Layer.Success<typeof nodeServicesLayer>;
