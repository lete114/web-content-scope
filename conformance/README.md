# WCS Conformance Test Vectors

Language-agnostic conformance vectors for `spec/WCS-1.0.md` (`1.0-draft` core). Each vector describes an input, a page fixture, and the expected result. Any implementation can use them to verify conformance.

## Files

| File | Vectors | Coverage |
|---|---|---|
| `01-validation.json` | 22 | Rule List structure, IDs, references, tree constraints, semantic names, cardinality, URLPattern, version |
| `02-url-matching.json` | 14 | hostname, subdomains, path, query/hash, exclude, priority, specificity, conflicts, normalization |
| `03-context.json` | 10 | document / shadow / frame, entry fallback, multiple hosts, Closed Shadow, cross-origin, pending, nesting |
| `04-locators.json` | 25 | css / xpath / text / role / attribute, fallback, exclude, cardinality, semantic default cardinality, extension types |
| `05-status.json` | 10 | Required/optional Group and Scope aggregation, Page Rule status |
| `06-selection.json` | 11 | Semantic / Scope ID selection, exclude, not-evaluated, overlap policies, same-node dedupe |
| `07-update-metadata.json` | 8 | `wcs-update/1.0` update metadata validation |

## Vector format

```json
{
  "format": "wcs-test-vectors/1.0",
  "suite": "locators",
  "vectors": [
    {
      "id": "locator-002",
      "title": "fallback: first locator fails, second matches",
      "spec": ["7.2"],
      "input": {
        "rule_list": {
          "format": "wcs/1.0-draft",
          "meta": { "id": "org.example.rules", "version": "1.0.0", "title": "Example Rule List" },
          "rules": [
            {
              "id": "org.example.test",
              "version": "1.0.0",
              "pages": [{ "...": "..." }]
            }
          ]
        },
        "page": {
          "url": "https://example.org/test",
          "document": "<!doctype html><html><body>...</body></html>",
          "shadowRoots": {
            "comments-host": "<div class=\"comment-body\">Hi</div>"
          },
          "frames": {
            "content-frame": {
              "url": "https://embed.example.org/doc",
              "document": "<html>...</html>",
              "accessible": true,
              "shadowRoots": {}
            }
          }
        },
        "selection": {
          "semantic": ["article", "document-title"],
          "scope_ids": ["org.example.test#article"],
          "exclude": { "semantic": ["comments"], "scope_ids": [] },
          "overlap_policy": "per-scope"
        }
      },
      "expect": {
        "rule_list_valid": true,
        "page_rule_results": [
          { "page_rule_id": "page", "status": "matched", "selected": true }
        ],
        "scope_results": [
          { "scope_id": "target", "status": "matched", "matched_node_count": 1, "winning_locator_ids": ["second"] }
        ],
        "processing_scopes": ["article"],
        "diagnostics": { "contains": [], "excludes": [] }
      }
    }
  ]
}
```

## Page fixture conventions

- `page.document`: HTML string for the page.
- `page.shadowRoots`: keyed by the host element's `data-wcs-test-id`. The value is a Shadow Root HTML string, or `{ "html": "...", "closed": true }` for a Closed Shadow Root.
- `page.frames`: keyed by the `iframe` / `frame` element's `data-wcs-test-id`. The value is `{ "url": "...", "document": "...", "accessible": true|false, "shadowRoots"?: {...} }`.
- A host element without a matching `shadowRoots` entry means the Shadow Root is not ready yet (`pending`).
- `accessible: false` means cross-origin / no permission (`unavailable`).
- `role` tests use HTML with ARIA attributes; the implementation computes role and accessible name.

## Other input fields

- `rule_list`: a single WCS Rule List (regular runtime vectors).
- `update_metadata`: a `wcs-update/1.0` update metadata object (section 10.3).
- `selection`: a `ScopeSelection`, see `spec/WCS-1.0.md` section 9.1.

## Expected result conventions (partial matching)

A test runner only needs to compare the fields listed in the vector; implementations do not have to output the exact same full JSON object.

- `rule_list_valid`: whether the Rule List passes structural/reference/graph validation (default `true`); invalid vectors use `false` plus diagnostic assertions.
- `update_metadata_valid`: whether the update metadata passes format validation (default `true`); invalid vectors use `false` plus diagnostic assertions.
- `page_rule_results`: expected effective Page Rules in order (`page_rule_id`, `status`, `selected`); an empty array means no effective rule.
- `scope_results`: matched by `scope_id`; compare the listed `status`, `matched_node_count`, and `winning_locator_ids`.
- `processing_scopes`: Scope IDs that still have nodes after `ScopeSelection` and overlap handling, in selection order.
- `diagnostics.contains`: diagnostic codes that must be present (set containment, order irrelevant).
- `diagnostics.excludes`: diagnostic codes that must not be present.
- Fields not listed in `expect` are not compared; implementations may emit extra diagnostics unless forbidden by `excludes`.

## Statuses and diagnostics

Statuses and diagnostic codes follow section 8 of `spec/WCS-1.0.md`. Common assertions:

- Required Group fails -> Scope `not-found` / `invalid`, Page Rule `invalid`.
- Optional Group fails -> Scope `partial`, Page Rule `partial` (when the Scope is required).
- Optional Scope fails -> does not affect Page Rule status.
- Tied Page Rules -> `rule-conflict`, no effective rule.
- Unsupported extension Locator -> `unsupported-locator`.
- Closed Shadow / cross-origin frame -> `context-unavailable`.

## Validation and running

- All valid `rule_list` values in the vectors pass `schema/wcs.schema.json`, and all valid `update_metadata` values pass `schema/wcs-update.schema.json`. Run `pnpm validate` in `tools/schema-validation` to check this.
- The specification does not ship a runner; implementers should read the vectors, build page fixtures, run their own WCS consumer, and compare the expected results.
- Recommended: run `01`–`07` as the core suite first, then extend based on implementation support.

Example: validate a Rule List from a vector with ajv (extract `input.rule_list` to a standalone file):

```bash
npx -p ajv-cli@5 -p ajv-formats ajv validate --spec=draft2020 -c ajv-formats \
  -s schema/wcs.schema.json -d rule-list.json
```
