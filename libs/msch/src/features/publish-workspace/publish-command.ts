import { Effect } from "effect";
import { Argument, Command } from "effect/cli";

import { checkChangedCompat } from "./model/compat-changed.ts";
import { writeCompatPlan } from "./model/compat-plan.ts";
import { checkCompat } from "./model/compat.ts";
import { checkConsumers } from "./model/consumers.ts";
import { publishToNpm } from "./model/npm.ts";
import { dispatchPending, planOf, writePlan } from "./model/plan.ts";
import { publishRelease } from "./model/release.ts";

/**
 * Positional argument naming the workspace to publish.
 * @hime5 msch.publish-command.directory-argument
 */
const directory = Argument.String("directory").pipe(
  Argument.withDescription("The workspace directory"),
);

/**
 * Subcommand that decides what publishing a workspace takes and writes the plan.
 * @hime5 msch.publish-command.plan
 */
const plan = Command.make("plan", { directory }, (input) =>
  planOf(input.directory).pipe(Effect.flatMap(writePlan)),
).pipe(Command.withDescription("Decides what publishing the workspace takes"));

/**
 * Subcommand that publishes a workspace to npm.
 * @hime5 msch.publish-command.npm
 */
const npm = Command.make("npm", { directory }, (input) => publishToNpm(input.directory)).pipe(
  Command.withDescription("Publishes the workspace to npm"),
);

/**
 * Subcommand that publishes a workspace as a GitHub Release.
 * @hime5 msch.publish-command.release
 */
const release = Command.make("release", { directory }, (input) =>
  publishRelease(input.directory),
).pipe(Command.withDescription("Publishes the workspace as a GitHub Release"));

/**
 * Subcommand that checks the packed workspace against the environments it says it supports.
 * @hime5 msch.publish-command.compat
 */
const compat = Command.make("compat", { directory }, (input) => checkCompat(input.directory)).pipe(
  Command.withDescription("Checks the packed workspace against what it says it supports"),
);

/**
 * Subcommand that checks the repositories using a workspace against its build.
 * @hime5 msch.publish-command.consumers
 */
const consumers = Command.make("consumers", { directory }, (input) =>
  checkConsumers([input.directory]),
).pipe(Command.withDescription("Checks the repositories that use the workspace against its build"));

/**
 * Subcommand that lists the workspaces whose compatibility is checked.
 * @hime5 msch.publish-command.compat-plan
 */
const compatPlan = Command.make("compat-plan", {}, () => writeCompatPlan()).pipe(
  Command.withDescription("Lists the workspaces whose compatibility is checked"),
);

/**
 * Subcommand that checks the compatibility of the workspaces a change touched.
 * @hime5 msch.publish-command.compat-changed
 */
const compatChanged = Command.make(
  "compat-changed",
  {
    directories: Argument.String("directory").pipe(
      Argument.withDescription("The workspace directories that changed"),
      Argument.variadic(),
    ),
  },
  (input) => checkChangedCompat(input.directories),
).pipe(Command.withDescription("Checks the compatibility of the workspaces that changed"));

/**
 * Subcommand that starts the publish workflow for every version not yet out.
 * @hime5 msch.publish-command.dispatch
 */
const dispatch = Command.make(
  "dispatch",
  { ref: Argument.String("ref").pipe(Argument.withDescription("The ref to publish from")) },
  (input) => dispatchPending(input.ref),
).pipe(
  Command.withDescription("Starts the publish workflow for every version that is not out yet"),
);

/**
 * Command that plans and publishes a workspace to npm and GitHub Releases.
 * @internal
 * @hime5 msch.publish-command.command
 */
export const publishCommand = Command.make("publish").pipe(
  Command.withDescription("Plans and publishes a workspace to npm and GitHub Releases"),
  Command.withSubcommands([
    plan,
    npm,
    release,
    compat,
    consumers,
    compatPlan,
    compatChanged,
    dispatch,
  ]),
);
