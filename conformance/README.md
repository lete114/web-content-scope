# WCS Conformance Test Vectors

Language-agnostic conformance vectors for `spec/WCS-1.0.md` (`1.0-draft` core). Each vector describes an input, an optional page fixture, and the expected result. Any implementation can use them to verify conformance.

## Files

| File | Vectors | Coverage |
|---|---|---|
| `01-validation.json` | 26 | RuleList structure, unique match IDs, unique rule names per match, references, URLPattern, semantics, rule types, Locators, Context steps, meta URLs, disabled rule |
| `02-url-matching.json` | 13 | include/exclude, wildcards, named params, query/hash, specificity, match-conflict, match-superseded, URL normalization, disabled rule |
| `03-context.json` | 10 | implicit document Context, shadow/frame find, fallback, multiple hosts, Closed Shadow, cross-origin, pending, nested frame→shadow |
| `04-locators.json` | 15 | css/xpath, ordered fallback, one-to-many, invalid CSS/XPath, matched_locator name/value, exclude semantics |
| `05-status.json` | 6 | per-rule statuses, context diagnostics, disabled rule, match conflict |
| `06-update-metadata.json` | 9 | `wcs-update/1.0` format, nested `meta`, `sha256`, HTTP(S) URLs, required/optional fields |
| `07-rule-type.json` | 9 | page-level `type: exclude` rules, exclude-only RuleList, result `type`, runtime maps, Context support and failure, separation from `rule.exclude` |

## Vector format

```json
{
  "format": "wcs-test-vectors/1.0",
  "suite": "locators",
  "vectors": [
    {
      "id": "locator-003",
      "title": "fallback: first fails, second matches",
      "spec": ["7.2"],
      "input": {
        "rule_list": {
          "format": "wcs/1.0-draft",
          "meta": { "id": "org.example.rules", "version": "1.0.0", "title": "Example Rule List" },
          "matches": [
            { "id": "example", "include": [{ "protocol": "https", "hostname": "example.org", "pathname": "/*" }] }
          ],
          "rules": [
            {
              "name": "target",
              "match": "example",
              "semantics": ["main-content"],
              "locators": [
                { "type": "css", "value": ".missing" },
                { "type": "css", "value": "main" }
              ]
            }
          ]
        },
        "page": {
          "url": "https://example.org/test",
          "document": "<!doctype html><html><body><main>Hello</main></body></html>"
        }
      },
      "expect": {
        "match_id": "example",
        "results": [
          { "name": "target", "status": "matched", "matched_count": 1, "matched_locator": "main" }
        ],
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

## Other input fields

- `rule_list`: a WCS Rule List.
- `page`: page fixture used with `evaluatePage()`.
- `update_metadata`: a `wcs-update/1.0` object used with `validateUpdateMetadata()`.

## Expected result conventions (partial matching)

A test runner only needs to compare the fields listed in the vector; implementations do not have to output the exact same full JSON object.

- `valid`: whether the Rule List passes validation (default not checked for page vectors).
- `match_id`: effective match ID; `null` means the field must be absent (no match or conflict).
- `results`: expected per-rule results in order, comparing `name`, optional `type`, `status`, `matched_count`, and optional `matched_locator`. For `type`, `null` asserts the field is absent (match rules); `"exclude"` asserts a page-level exclude result.
- `elements_counts`: optional map of rule name to expected runtime `elements_by_rule` element count.
- `excluded_counts`: optional map of rule name to expected runtime `excluded_by_rule` element count.
- `diagnostics.contains`: diagnostic codes that must be present (top-level or rule-level, order irrelevant).
- `diagnostics.excludes`: diagnostic codes that must not be present.
- `update_metadata_valid`: whether update metadata passes validation.
- Fields not listed in `expect` are not compared; implementations may emit extra diagnostics unless forbidden by `excludes`.

## Statuses and diagnostics

Statuses and diagnostic codes follow section 8 of `spec/WCS-1.0.md`. Common assertions:

- All locators miss -> rule `not-found`.
- Invalid CSS/XPath -> rule `invalid` + `invalid-locator`.
- Shadow/iframe not found -> rule `not-found` + `context-not-found`.
- Closed Shadow / cross-origin frame -> rule `unavailable` + `context-unavailable`.
- Tied matches -> `match-conflict`, no `match_id`, empty `results`.
- More specific match wins -> `match-superseded` (info).

## Validation and running

- All valid `rule_list` values in the vectors pass `schema/wcs.schema.json`, and all valid `update_metadata` values pass `schema/wcs-update.schema.json`. Run `pnpm validate` in `tools/schema-validation` to check this.
- The specification does not ship a runner; implementers should read the vectors, build page fixtures, run their own WCS consumer, and compare expected results.
- Recommended: run `01`–`07` as the core suite first, then extend based on implementation support.
