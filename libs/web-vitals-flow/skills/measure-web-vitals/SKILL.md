---
name: measure-web-vitals
description: Use when checking whether a website's Core Web Vitals (LCP, INP, CLS) are good enough, or when a CI job must fail after a deploy when page loads or clicks on internal links get slow or shift the layout, with the web-vitals-flow command of @r_masseater/web-vitals-flow. Covers choosing the pages and run count, passing flags to Chrome in a container, reading the table, the HTML and JSON reports and the error, links reported as not measured, and exporting the traces of a run.
---

# measure-web-vitals

`web-vitals-flow` drives Chrome through a Lighthouse user flow. For each URL it loads the page, then goes back to that page once per same-origin link on it and clicks the link. It repeats the whole flow several times, takes the median of each metric for each step, prints a table and exits with an error when the median LCP, INP or CLS of any step scores below 0.9, the passing score of Lighthouse.

## Setup

The command needs Node.js 26.13.1 or later and an installed Chrome. Run it against a deployed or locally served site:

```sh
vp dlx @r_masseater/web-vitals-flow --runs 5 --report-dir web-vitals --chrome-flags="--no-sandbox" https://example.com/ https://example.com/pricing
```

The run succeeds when it exits with 0 and writes `flow-1.html`, `flow-1.json` and the files of each later run to `web-vitals`. Chrome is found from `CHROME_PATH` or the usual install locations; when none is found, the run fails with `Chrome was not found. Set CHROME_PATH to its executable.`

## Core Patterns

### Choose what is measured

Each URL argument becomes a step named `load <url>`, measured as a Lighthouse navigation. Every `<a href>` on that page whose origin equals the page's origin becomes a step named `<url> -> <link>`, measured as a Lighthouse timespan around a real mouse click. Links are compared without their `#fragment`, duplicates are clicked once, and a link to the page itself is skipped. A link that redirects within the site is measured until the final page has loaded. Links to other origins, links that open a new tab, downloads and links drawn inside an SVG are never followed, and links on the pages reached by a click are not followed either: to measure a deeper page, pass its URL as another argument.

| Step              | Metrics that can appear  | Judged   |
| ----------------- | ------------------------ | -------- |
| `load <url>`      | LCP, CLS, FCP, TTFB, TBT | LCP, CLS |
| `<url> -> <link>` | INP, CLS, TBT            | INP, CLS |

A metric appears only when Lighthouse reports it for that step. FCP, TTFB and TBT are printed with their scores but never fail the run.

### Gate a deploy in CI

Run the command as a step after the deploy finishes and let its exit code decide. Keep the default of 5 runs unless the job time matters; `--runs` must be 3 or more, because the median of fewer runs is not used. The reports are written before the judgment, so upload the report directory in a later step that also runs when this one fails:

```sh
vp dlx @r_masseater/web-vitals-flow --report-dir web-vitals --chrome-flags="--no-sandbox" "$DEPLOY_URL"
```

When Lighthouse fails to record the trace of a step (`NO_NAVSTART` and similar errors), that run of the flow is measured again, up to two more times. If the last try fails too, the step is a `web-vitals-flow/load` finding. A page that does not load is never tried again.

A failing run prints the table, then one finding for each step and metric that failed, then the summary, all to stdout, and exits with 1:

```text
  × web-vitals-flow/cls: CLS 0.250 scored 0.00, below the passing score 0.90
    ╭─[load https://example.com/]
    ╰────

web-vitals-flow: 検査して、指摘が 1 件
```

### Pass flags to Chrome

`--chrome-flags` takes one value holding every Chrome flag, separated by spaces. Write it with `=` and quote it when it holds several flags:

```sh
vp dlx @r_masseater/web-vitals-flow --chrome-flags="--no-sandbox --disable-dev-shm-usage" https://example.com/
```

In a container, pass `--no-sandbox`, as the package README says.

### Read the reports of a run

`flow-<run>.html` is the Lighthouse flow report of one run and `flow-<run>.json` is its `FlowResult`; the step names in them match the table. The table is the median over all runs, so a single run's report can be better or worse than the table. Open the report of the run closest to the median to see the elements behind a poor LCP or CLS.

### Export the traces of a run

The command sends OpenTelemetry spans named `measureFlow`, `web-vitals.load`, `web-vitals.transition`, `web-vitals.audit` and `reportFindings` with the service name `web-vitals-flow`. Set both variables, because an endpoint alone exports nothing:

```sh
OTEL_EXPORTER_OTLP_ENDPOINT=http://localhost:4318 OTEL_TRACES_EXPORTER=otlp vp dlx @r_masseater/web-vitals-flow https://example.com/
```

Each `web-vitals.transition` span carries `from`, `to` and `web_vitals.link.clickable`; `reportFindings` carries `findings.count` and `findings.rules`, and has an error status when the run fails.

## Common Mistakes

### HIGH: Splitting the value of `--chrome-flags` from the flag

Wrong:

```sh
vp dlx @r_masseater/web-vitals-flow --chrome-flags --no-sandbox https://example.com/
```

Correct:

```sh
vp dlx @r_masseater/web-vitals-flow --chrome-flags="--no-sandbox" https://example.com/
```

A value that starts with `--` is read as another flag, so the command stops with `Missing value for flag --chrome-flags` and `Unrecognized flag: --no-sandbox`, exits with 1 and measures nothing. A CI step that only checks the exit code reads this as a failed vitals check.

### HIGH: Lowering `--runs` below 3 to make CI faster

Wrong: `--runs 1` or `--runs 2`. The command refuses the value with `--runs is too few; the median needs at least 3 runs`, exits with 1 and writes no reports. Use `--runs 3` for the shortest accepted job.

### MEDIUM: Expecting every link to be measured

A link that is hidden, folded inside a closed `<details>`, scrolled under another element or otherwise has no clickable point is not clicked. Its step is listed under `Not measured: no clickable link` after the table and does not fail the run. Pass the target URL as an argument to measure its load instead, or make the link visible on the page the flow loads. A link whose click does not change the address within 30 seconds, such as one that opens a dialog, keeps its measurements and is also listed under `Clicked, but the address did not change`.

### MEDIUM: Expecting TBT, FCP or TTFB to fail the run

Only LCP, INP and CLS are judged. A TBT score of 0.71 is printed and the run still exits with 0. Check those metrics in the JSON report when they matter.

## Completion

The task is done when the command exits with 0 against the target pages, the table lists a `load` step for every URL and a `->` step for every link that should be measured, nothing that should be measured appears under `Not measured`, and the report directory holds an HTML and a JSON file for each run. When it exits with 1, read stdout: a `web-vitals-flow/<metric>` finding names the step and metric to fix, `web-vitals-flow/load` names a page that did not load in at least one run (a 404, a refused connection, nothing painted, or a trace that Lighthouse could not record in three tries), and a message on stderr instead of findings means the run did not measure anything.

## 出典

- [README](../../README.md)
- [command and flags](../../src/web-vitals-flow-command.ts)
- [flow and link clicking](../../src/measure-flow/flow.ts)
- [metrics, median and judgment](../../src/web-vitals/metrics.ts)
- [behavior test](../../src/web-vitals-flow-command.test.ts)
