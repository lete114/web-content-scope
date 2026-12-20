# Real-page & performance benchmark

Validates `@web-content-scope/core` on real web pages and measures `evaluatePage` latency.

## Run

```bash
cd packages/core
pnpm benchmark
```

Requires `playwright` (system Chrome headless) and `vite` (temporarily bundles the library as an IIFE for page injection), both dev dependencies.

## Scenarios

| Scenario | URL | Rule |
|---|---|---|
| `wikipedia-medium` | `https://en.wikipedia.org/wiki/Web_browser` | `#firstHeading` + `#mw-content-text .mw-parser-output` |
| `wikipedia-large` | `https://en.wikipedia.org/wiki/United_States` | Same (larger DOM) |
| `wikipedia-zh` | `https://zh.wikipedia.org/wiki/网页浏览器` | Same (Chinese page) |
| `mdn-document` | `https://developer.mozilla.org/en-US/docs/Web/API/Document` | `h1` + `main#content` |
| `github-readme` | `https://github.com/lete114/chrome-translate` | `h1` + `article.markdown-body` |

Each scenario runs:

- **normal**: the site's rule with the translation semantic selection (`document-title` / `main-content` / `article`, `outermost`), 3 warm-up runs followed by 20 timed runs;
- **stress**: a synthetic rule that scans all page elements with `text` (contains), `role` (heading), and `attribute` (class exists), 5 timed runs.

## Output and thresholds

- The console prints latency (min / median / p95 / max), DOM element count, Scope statuses, and selected node counts for each scenario.
- Full results are written to `benchmarks/last-results.json` (local generated file, not committed).
- Default thresholds: normal median <= 10 ms, stress median <= 100 ms; override with `WCS_BENCH_NORMAL_MS` / `WCS_BENCH_STRESS_MS`.
- The script exits non-zero if any scenario has `rule_list_valid: false`, not all Scopes `matched`, any diagnostics, or exceeds a threshold.

## Notes

- Real-site DOM changes over time; selectors may need updates when a site redesigns.
- Results depend on network, page load completeness, and Chrome version; use them for trend comparison rather than absolute numbers.
