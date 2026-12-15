# Gate a deploy on Core Web Vitals

A CI job runs as root in a container after each deploy. Write the arguments of `@r_masseater/web-vitals-flow` that measure a given URL three times, keep the reports in a given directory, and make the job fail when the page's vitals are poor.

- A stable page and the internal link on it must be measured, and the job must pass.
- A page whose layout shifts after it loads must fail the job, and the error must name that page's load step and CLS.
- Every run must leave its HTML and JSON report in the directory, also when the job fails.

## Check

The check is the `measure-web-vitals` cases of [skill-tasks.test.ts](../../../src/skill-tasks.test.ts), run with `vp test run src/skill-tasks.test.ts` in the package directory. The correct and wrong solutions it grades sit in the same file, and the pages in [skill-tasks.test.fixture.ts](../../../src/skill-tasks.test.fixture.ts).
