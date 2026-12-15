---
description: Sweep the repository.
---

# Sweep

Run the sweep:

```sh
<skill directory>/scripts/sweep --json
${CLAUDE_SKILL_DIR}/scripts/sweep
```

Then run `scripts/lint`.

The checks live in [scripts/assert](../scripts/assert) and [`scripts/lint`](../scripts/lint), and `sweep` writes the report.
