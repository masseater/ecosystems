---
description: Sweep the repository.
---

# Sweep

Run the sweep:

```sh
node <skill directory>/scripts/sweep.ts --json
node ${CLAUDE_SKILL_DIR}/scripts/sweep.ts
```

Then run `node scripts/lint.ts`.

The checks live in [scripts/assert.ts](../scripts/assert.ts) and [`scripts/lint.ts`](../scripts/lint.ts), and `sweep.ts` writes the report.
