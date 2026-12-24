# @web-content-scope/core

Official reference implementation of **WCS 1.0-draft**: a **pure-function library** for validating and evaluating WCS data.

- Zero runtime dependencies.
- Callers pass the DOM (`Document` from the browser, or a `Document` from `jsdom` / `happy-dom` in Node) and receive plain results.
- Storage, networking, and application-specific selection/processing stay in the consumer.

## API

```ts
import {
  evaluatePage,
  serializeEvaluationResult,
  validateRuleList,
  validateUpdateMetadata,
} from '@web-content-scope/core'

// 1. Validate a WCS Rule List
const validation = validateRuleList(ruleList)
// { valid: boolean, diagnostics: Diagnostic[] }

// 2. Evaluate a page
const result = evaluatePage(ruleList, {
  url: location.href,
  document,
})
// result:
// {
//   valid, id, version, match_id?,
//   results: [{ name, type?, status, matched_count, matched_locator?, diagnostics }],
//   elements_by_rule, excluded_by_rule, diagnostics
// }
// type is "exclude" for page-level exclude rules and omitted for match rules.

// 3. Strip runtime-only DOM references before serialization
const serialized = serializeEvaluationResult(result)

// 4. Validate wcs-update/1.0 metadata returned by meta.update_url
const updateCheck = validateUpdateMetadata(metadata)
// { valid: boolean, diagnostics: Diagnostic[] }
```

### Runtime vs serialized results

`evaluatePage()` returns `elements_by_rule: Map<string, Element[]>` and `excluded_by_rule: Map<string, Element[]>` for runtime use. DOM element references cannot be serialized.

`elements_by_rule` contains matched elements for both match rules and page-level exclude rules (`RuleResult.type === 'exclude'`). `excluded_by_rule` contains only match rules' `rule.exclude` matches.

For JSON output or validation against `schema/wcs-result.schema.json`, use `serializeEvaluationResult(result)`, which removes both runtime maps.

Consumer-side semantic filtering, overlap handling, and application of page-level exclusion are not part of the core API. Consumers inspect `results`, `elements_by_rule`, and `excluded_by_rule` directly. A consumer may combine include elements from one RuleList with exclude rules from another (for example local exclude rules applied to a subscription selection), removing include elements equal to or contained by excluded elements; exclusion takes precedence over inclusion.

### Validation boundary

- **JSON Schema** (`schema/`) handles field-level validation: required fields, types, enums, formats, unknown fields.
- **`validateRuleList()`** handles structural / cross-field / graph constraints: unique match IDs, unique rule names within a match across both rule types, valid `rule.match` references, URL patterns, semantic names, rule type constraints, Locator types/values, and Context steps.
- **`validateUpdateMetadata()`** handles `wcs-update/1.0` format, shared `meta` validation, and SHA-256 format.
- Use both together. The official library does not duplicate the full field-level JSON Schema validation.

### `contextAdapter` (optional)

By default the library uses live DOM capabilities:

- `shadow`: resolve when `host.shadowRoot` exists, otherwise `pending`;
- `frame`: resolve when `iframe.contentDocument` exists, otherwise `unavailable`.

Environments that can distinguish Closed Shadow Roots, preloaded iframes, or test fixtures can inject a `contextAdapter`:

```ts
evaluatePage(ruleList, {
  url,
  document,
  contextAdapter: {
    resolveShadow(host) {
      return host.shadowRoot
        ? { status: 'resolved', root: host.shadowRoot }
        : { status: 'pending' }
    },
    resolveFrame(host) {
      const frameDocument = host.contentDocument
      return frameDocument
        ? { status: 'resolved', document: frameDocument }
        : { status: 'unavailable' }
    },
  },
})
```

`contextAdapter` is a pure input callback; it does not involve network or storage.

## Scope

The library handles Rule List validation, page evaluation, update metadata validation, and result serialization. Loading rules, fetching subscriptions or update metadata, persisting state, and consumer-specific selection/overlap handling remain the responsibility of the application.

## Development

```bash
cd packages/core
pnpm install
pnpm build   # tsc -> dist/
pnpm test    # Vitest browser mode, system Chrome headless, all ../../conformance vectors
pnpm benchmark  # real pages + performance thresholds
```

Current results: **90 passed** (88 conformance vectors + 2 result serialization/type tests).

- Tests use Vitest browser mode (`@vitest/browser-playwright` + system Chrome), not jsdom.
- `vitest`, `playwright`, `vite`, and `typescript` are dev dependencies only; runtime has zero dependencies.
- `dist/` and `node_modules/` are not committed.

## Known simplifications

- Core Locator types are only `css` and `xpath`; `text`, `role`, `attribute`, `regex`, and extension Locator types are not part of the draft core.
- Context types are only `shadow` and `frame`; the main document Context is implicit.
- The reference implementation does not implement full JSON Schema field validation; see "Validation boundary".
