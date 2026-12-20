# @web-content-scope/core

Official reference implementation of **WCS 1.0-draft**: a **pure-function library** for validating and evaluating WCS data.

- Zero runtime dependencies.
- Callers pass the DOM (`Document` from the browser, or a `Document` from `jsdom` / `happy-dom` in Node) and receive plain results.
- Storage, networking, and application-specific logic stay in the consumer.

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
  selection: {
    semantic: ['document-title', 'main-content', 'article'],
    overlap_policy: 'outermost',
  },
})
// result:
// {
//   rule_list_valid, rule_list_id, rule_list_version,
//   rule_set_id, rule_set_version,
//   page_rule_results, scope_results,
//   processing_scopes, elements_by_scope, diagnostics
// }

// 3. Strip runtime-only DOM references before serialization
const serialized = serializeEvaluationResult(result)

// 4. Validate wcs-update/1.0 metadata returned by meta.update_url
const updateCheck = validateUpdateMetadata(metadata)
// { valid: boolean, diagnostics: Diagnostic[] }
```

### Runtime vs serialized results

`evaluatePage()` returns `elements_by_scope: Map<string, Element[]>` for runtime use. DOM element references cannot be serialized.

For JSON output or validation against `schema/wcs-result.schema.json`, use `serializeEvaluationResult(result)`, which removes `elements_by_scope`.

### Validation boundary

- **JSON Schema** (`schema/`) handles field-level validation: required fields, types, enums, formats.
- **`validateRuleList()`** handles structural / cross-field / graph constraints: ID uniqueness, references, Context/Scope trees, semantic names, cardinality, URLPattern, and similar checks.
- **`validateUpdateMetadata()`** handles `wcs-update/1.0` update metadata format, ID, SemVer, HTTPS URL, SHA-256, and optional field types.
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

The library handles validation and evaluation. Loading rules, fetching subscriptions or update metadata, persisting state, and consumer-specific selection remain the responsibility of the application.

## Development

```bash
cd packages/core
pnpm install
pnpm build   # tsc -> dist/
pnpm test    # Vitest browser mode, system Chrome headless, all ../../conformance vectors
pnpm benchmark  # real pages + performance thresholds
```

Current results: **101 passed** (100 conformance vectors + serialized result test).

- Tests use Vitest browser mode (`@vitest/browser-playwright` + system Chrome), not jsdom.
- `vitest`, `playwright`, `vite`, and `typescript` are dev dependencies only; runtime has zero dependencies.
- `dist/` and `node_modules/` are not committed.

## Known simplifications

- `role` accessible names support `aria-labelledby`, `aria-label`, native naming (`<label>`, `alt`, button/input value), visible text content, and `title` fallback; full WAI-ARIA AccName edge cases (CSS visibility, shadow-crossing references) remain environment-dependent.
- The reference implementation does not implement full JSON Schema field validation; see "Validation boundary".
