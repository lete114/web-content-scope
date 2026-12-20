# WCS JSON Schema

JSON Schema Draft 2020-12 definitions for the `1.0-draft` core specification in `spec/WCS-1.0.md`.

| File | Purpose |
|---|---|
| `wcs.schema.json` | Validates WCS Rule Lists (`RuleList`: `format`, `meta`, `rules`) |
| `wcs-update.schema.json` | Validates `wcs-update/1.0` update metadata used by `meta.update_url` |
| `wcs-result.schema.json` | Validates the serializable `EvaluationResult` (without runtime `elements_by_scope`) |

Notes:

- Standard fields use `snake_case`.
- A Rule List contains a metadata object (`meta`) and a non-empty `rules` array. Each element of `rules` is a Rule Set for one website or site family, and contains a non-empty `pages` array of Page Rules.
- `$id` currently uses the placeholder `https://wcs.example/schema/1.0-draft/...`; replace it with the real address before the final release.
- JSON Schema only validates object structure and field formats. Cross-object constraints (unique IDs, valid references, single-root Context Tree, acyclic Scope Tree, `min <= max`) are validated by consumers according to the specification.
- `elements_by_scope` (DOM element references) is runtime-only and is not part of `wcs-result.schema.json`; use `serializeEvaluationResult()` from the official library before serialization.
- Validate examples with `ajv-cli` and `ajv-formats`:

```bash
npx -p ajv-cli@5 -p ajv-formats ajv validate --spec=draft2020 -c ajv-formats \
  -s schema/wcs.schema.json -d path/to/rule-list.json
```
