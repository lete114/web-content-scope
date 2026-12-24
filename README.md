# Web Content Scope (WCS)

**Web Content Scope (WCS)** is an open, declarative format for describing the meaningful content regions of a web page — such as the title, article body, comments, code blocks, or navigation.

The goal is simple: instead of every translation plugin, reader mode, read-aloud tool, or AI assistant writing its own site-specific scraping rules, they can all share the same WCS Rule Lists.

WCS is not tied to any browser, extension, translation engine, or product. The format is designed for anyone who needs to understand what is on a web page.

## Why WCS?

Most tools that process web content need to answer the same questions:

- Where is the main article on this page?
- Which part is the title?
- What should be skipped — navigation, ads, sidebars, comments?
- Is this still the same page after a redesign or a single-page navigation?
- How can local user rules and community subscriptions work together?

Today every tool answers these questions privately, with its own selectors and site rules. WCS makes those answers portable:

- **One rule list, many consumers** — a translation plugin, a reader mode, and an AI summarizer can all read the same rules.
- **Content meaning, not just selectors** — rules say *what* a region is (`article`, `document-title`, `comments`), not only how to find it.
- **Safe by design** — rules are declarative data. They never execute JavaScript and never ask a tool to click, submit, or fetch anything.
- **Built for change** — rules describe how to locate content and report when something is missing, inaccessible, or ambiguous.

## How it works (in plain words)

A WCS Rule List contains reusable URL matches and rules for one or more websites:

```text
RuleList
├─ meta (identity, version, title, update URLs)
├─ matches[] (URL match definitions: include / exclude URL patterns)
└─ rules[] (content regions and page-level exclusion regions)
   ├─ name, type?, match, enabled, semantics (match rules only)
   ├─ locators[] (css / xpath, ordered fallback)
   ├─ exclude[]? (optional subregions inside matched elements to skip)
   └─ context[]? (optional Shadow DOM / iframe entry chain)
```

When a consumer opens a page, it selects the most specific matching `match`, evaluates the rules that reference it, finds each content region using its Locators, and reports per-rule statuses such as `matched`, `not-found`, `invalid`, `pending`, `unsupported`, or `unavailable`. Rules with `type: exclude` match page-level exclusion regions instead of content; consumers remove include elements equal to or contained by those regions from the final selection, so a local exclude rule can also exclude part of a subscription selection. The consumer then decides what to do with each region — for example, translate `document-title` and `article`, and skip `navigation` and `advertisement`.

## What is in this repository

This repository contains:

- `spec/WCS-1.0.md` — the WCS 1.0 core specification
- `schema/` — JSON Schemas for WCS Rule Lists, update metadata, and evaluation results
- `conformance/` — language-agnostic conformance test vectors
- `packages/core/` — the official library `@web-content-scope/core` (source, browser tests, and benchmarks)
- `tools/schema-validation/` — repository-level JSON Schema validation for conformance vectors and examples
- `LICENSE.md` — MIT license

## Status

WCS is currently in **draft 1.0** (`wcs/1.0-draft`). It is not yet a final `1.0` standard.

## Contributing

WCS is an open specification. Contributions are welcome in the form of specification clarifications and edge cases.

## License

MIT — see `LICENSE.md`.
