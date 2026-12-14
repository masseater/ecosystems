# Add a script to package.json

## Task

Write `add-script.ts` exporting `addScript(directory, name, command)`, an Effect that adds one script to the `package.json` in `directory` without changing anything else.

## Fixture

`app/package.json` with `name`, `"type": "module"` and a `build` script. The solutions the check runs are in [the fixture](../../../src/skill-tasks/skill-tasks.test.fixture.ts).

## Check

[The check](../../../src/skill-tasks/skill-tasks.test.ts) runs the solution in a temporary workspace that links this package, under the describe block `edit-package-manifests: add a script`.

- Expected: After `addScript("app", "test", "vp test run")` the file holds `name`, `type`, and both `build` and `test` scripts.
- The mistake the skill warns about: Writing back what `readPackageJson` returned drops `type`; passing only `{ scripts: { test } }` to `updatePackageJson` drops `build`. The check fails for both.
