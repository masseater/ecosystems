# @r_masseater/repo-kit

Reads a repository for the checks of msch and the concept checker.

```ts
import { nodeRepositoryFiles } from "@r_masseater/repo-kit/node-repository-files";
import { listConfigFiles, withProject } from "@r_masseater/repo-kit/project";
import { RepositoryFiles } from "@r_masseater/repo-kit/repository-files";
```

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/repo-kit": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.
