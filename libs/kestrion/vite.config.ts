import { library } from "@r_masseater/msch/library";

export default library({
  entry: {
    index: "src/app/index.ts",
    npm: "src/app/npm.ts",
    pnpm: "src/app/pnpm.ts",
    node: "src/app/node.ts",
  },
});
