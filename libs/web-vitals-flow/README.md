# @r_masseater/web-vitals-flow

Measures Web Vitals of page loads and same-origin link transitions with
[Lighthouse user
flows](https://github.com/GoogleChrome/lighthouse/blob/main/docs/user-flows.md).

It reports LCP, INP and CLS. It also reports FCP, TTFB and TBT. For each step
whose LCP, INP or CLS misses the passing score of Lighthouse, it prints a finding
and exits with 1. A page that does not load is a finding too.

When Lighthouse fails to record a trace, the flow is measured again, up to two
more times.

It requires Node.js 26 or later and Chrome.

```sh
vp dlx @r_masseater/web-vitals-flow https://example.com/
```

`--chrome-flags` passes space-separated flags to Chrome. In a container, pass
`--chrome-flags="--no-sandbox"`. Set `CHROME_PATH` when Chrome is not found.

## Core Concepts

- **Flow**: page loads and link transitions within one origin, measured in order. Links that open a new tab or download a file are left out.
- **Step**: one load or transition. A step whose LCP, INP or CLS misses the passing score is a finding.

## Agent skills

The package ships agent skills in `skills/`. Add `permissions: { "@r_masseater/web-vitals-flow": { skills: true } }` to `pnpm-workspace.yaml` and `vp install` links them into the skill directories of your agents.

## License

MIT
