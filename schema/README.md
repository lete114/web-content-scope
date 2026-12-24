# WCS JSON Schema

JSON Schema Draft 2020-12 definitions for the `1.0-draft` core specification in `spec/WCS-1.0.md`.

| File | Purpose |
|---|---|
| `wcs.schema.json` | Validates WCS Rule Lists (`format`, `meta`, `matches`, `rules`) |
| `wcs-update.schema.json` | Validates `wcs-update/1.0` update metadata used by `meta.update_url` |
| `wcs-result.schema.json` | Validates the serializable `EvaluationResult` (without runtime `elements_by_rule`) |

Notes:

- Standard fields use `snake_case`.
- `wcs.schema.json` supports only `css` and `xpath` Locators; `attribute`, `text`, `role`, and extension Locator types are not part of the core.
- URL Pattern objects support six components: `protocol`, `hostname`, `port`, `pathname`, `search`, `hash`.
- `$id` uses the repository raw URL `https://raw.githubusercontent.com/lete114/web-content-scope/main/schema/...`.
- JSON Schema only validates object structure and field formats, including the conditional fields of `type: "match"` versus `type: "exclude"` rules. Cross-object constraints (unique `match.id`, unique `rule.name` within a match, valid `rule.match` references) are validated by consumers according to the specification.
- `wcs-result.schema.json` allows an optional `RuleResult.type`; match results MUST omit it, and page-level exclude rules set it to `"exclude"`.
- `meta.update_url`, `meta.download_url`, and update metadata URLs accept `http://` and `https://`; transport and trust policy is left to consumers.
- `elements_by_rule` and `excluded_by_rule` (DOM element references) are runtime-only and are not part of `wcs-result.schema.json`; use `serializeEvaluationResult()` from the official library before serialization.
- Validate examples with `ajv-cli` and `ajv-formats`:

```bash
npx -p ajv-cli@5 -p ajv-formats ajv validate --spec=draft2020 -c ajv-formats \
  -s schema/wcs.schema.json -d path/to/rule-list.json
```
