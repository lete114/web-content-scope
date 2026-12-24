# Web Content Scope (WCS) Specification 1.0

**Status:** Slim draft (for design review)  
**Version identifier:** `1.0-draft`  
**Date:** 2026-12-21  
**Normative language:** The terms MUST, MUST NOT, SHOULD, SHOULD NOT, and MAY in this document are to be interpreted as defined in RFC 2119 / RFC 8174; they have normative meaning only when written in all capitals.

> This document is the **slim core** of WCS 1.0: it keeps only what is necessary for rule authors and consumers to interoperate. Advanced features are deferred to later versions (see section 14).

---

## 1. Abstract

WCS is a declarative data format independent of browsers, plugins, and runtimes. It describes logical content regions and page-level exclusion regions on web pages (rules), how to locate them (Locators), optional semantic labels, and the browsing context in which locating happens (Contexts).

Consumers read WCS Rule Lists, find content regions and page-level exclusion regions on a page, and hand content to translation, reading, read-aloud, summarization, or other processing logic. WCS defines only **what** content exists and how to locate it; it does not define consumer-side selection, overlap handling, or UI.

WCS is not tied to translation or any specific product.

---

## 2. Design Principles

1. **Declarative**: Rules are data, not code. Remote rules MUST NOT execute arbitrary JavaScript or require actions such as clicking, submitting, or visiting URLs.
2. **Semantics separated from processing**: A match rule describes "what this content is"; an exclude rule describes a page-level region to remove. How located regions are processed is decided by the consumer.
3. **Logic decoupled from the DOM**: Rules describe logical content and exclusion regions; the DOM structure is only how locators find them.
4. **Minimal core**: 1.0 provides only the core evaluation loop; advanced capabilities are deferred to later versions (section 14).

### 2.1 Base Capabilities

**Base (must be stable in 1.0)**:

- the RuleList -> matches[] / rules[] structure;
- RuleList metadata (`meta`) with identity, version, and optional update URLs;
- reusable URL `matches[]` and flat content `rules[]`;
- Rules with `name`, `type`, `match`, `enabled`, `locators`, optional `context`, match-only `semantics` and `exclude`, including page-level exclusion rules (`type: "exclude"`);
- core Locators: `css` / `xpath`, ordered fallback;
- implicit main-document Context plus `shadow` / `frame` Context steps with `find` locators;
- URL Pattern matching with six components, specificity comparison, and conflict detection;
- Rule statuses and per-rule results;
- the core semantic vocabulary;
- direct RuleList subscriptions and `wcs-update/1.0` update metadata;
- a declarative data model with no executable fields.

**Future compatible additions**:

- additional core semantic names;
- additional core Locator types or Context types in compatible minor versions;
- namespaced semantic names (`namespace:name`);
- consumer-side selection and overlap policies;
- RuleList composition, distribution profiles, signatures, and other deferred features.

### 2.2 Compatibility Rules

1. Within the same major version (1.x), MUST NOT add required fields. New core fields MUST be optional so old documents remain valid.
2. Within the same major version, MUST NOT change the meaning of existing fields, statuses, semantic names, or defaults.
3. New Locator or Context types are added only in compatible minor versions; core type names are reserved.
4. The core status enum stays small and closed.
5. Format version `wcs/1.0` -> `wcs/1.1` allows only compatible additions. When an old consumer encounters an unknown minor version, it either handles it as unknown optional content or explicitly reports `unsupported-version`; it MUST NOT pretend to understand it.
6. The core vocabulary only grows; the meaning of existing semantics stay stable within the same major version.
7. Unknown fields in the same format version are invalid. Unknown fields in a newer minor format version are handled according to sections 2.2 and 13.

---

## 3. Data Model

### 3.1 Top-Level Structure

```text
RuleList
 ├─ $schema         (MAY, string, JSON Schema URL)
 ├─ format          (REQUIRED, string, e.g. "wcs/1.0-draft")
 ├─ meta            (REQUIRED, RuleListMeta)
 ├─ matches         (REQUIRED, non-empty Match array)
 └─ rules           (REQUIRED, non-empty Rule array)
```

A RuleList contains reusable URL match definitions (`matches`) and flat rules (`rules`) for content regions and page-level exclusions. Each rule references one match by ID.

### 3.2 RuleList Meta

```text
RuleListMeta
 ├─ id              (REQUIRED, stable identifier)
 ├─ version         (REQUIRED, SemVer 2.0.0)
 ├─ title           (MAY, string)
 ├─ description     (MAY, string)
 ├─ update_url      (MAY, HTTP(S) URL returning wcs-update/1.0 metadata)
 └─ download_url    (MAY, HTTP(S) URL returning the latest RuleList)
```

- `id` is the stable identity of the whole RuleList. It MUST match `^[a-z0-9][a-z0-9._-]{0,63}$` (ASCII lowercase letters, digits, `.`, `-`, `_`; length 1–64; first character alphanumeric). Reverse-domain style such as `org.example.rules` is recommended.
- WCS has no central registry, so uniqueness is a convention. Two sources providing the same `meta.id` represent the same logical RuleList; consumers decide how to handle differing versions or digests.
- `version` uses SemVer 2.0.0; semantic content changes MUST bump it.
- If `title` is omitted, consumers SHOULD display `meta.id` as fallback.
- `update_url` and `download_url`, when present, MUST be absolute `http://` or `https://` URLs. Whether a consumer fetches an `http://` URL, and how it handles credentials or trust, is consumer policy.
- Consumers decide whether and how to use `update_url` and `download_url`; WCS does not define update scheduling, version comparison, confirmation, or replacement policy.

### 3.3 Matches and URL Patterns

```text
Match
 ├─ id              (REQUIRED, unique within RuleList, same character rules as meta.id)
 ├─ include         (REQUIRED, non-empty UrlPattern array)
 └─ exclude         (MAY, UrlPattern array)

UrlPattern
 ├─ protocol        (MAY, string)
 ├─ hostname        (MAY, string)
 ├─ port            (MAY, string)
 ├─ pathname        (MAY, string)
 ├─ search          (MAY, string)
 └─ hash            (MAY, string)
```

- Omitted URL Pattern components default to `*`, which does not constrain that component. In particular, omitted `search` / `hash` ignore query strings and fragments by default.
- Matching any `include` pattern passes; matching any `exclude` pattern rejects (exclude takes precedence).
- URL Pattern semantics follow the WHATWG URL Pattern Standard; named parameters, wildcards, and modifiers are supported.
- `match.id` is unique within the RuleList and is referenced by `rules[].match`.
- When multiple matches match the same URL, the most specific match wins (section 5.2). Equal specificity reports `match-conflict`.

### 3.4 Rules

```text
Rule
 ├─ name            (REQUIRED, non-empty string, unique within its match)
 ├─ type            (MAY, "match" | "exclude", default "match")
 ├─ match           (REQUIRED, match.id reference)
 ├─ enabled         (MAY, boolean, default true)
 ├─ semantics       (REQUIRED for match rules; forbidden for exclude rules)
 ├─ locators        (REQUIRED, non-empty Locator array, ordered fallback)
 ├─ exclude         (MAY for match rules; forbidden for exclude rules)
 └─ context         (MAY, non-empty ContextStep array, outer-to-inner)
```

- `name` is a stable readable identifier for the content region or exclusion region. It can be any non-empty string (including Unicode and emoji). It is unique within the same `match` across both rule types; different matches may reuse the same rule name. It does not affect locator matching.
- `type` is optional and defaults to `"match"`. A match rule (type omitted or `"match"`) describes a content region. A page-level exclusion rule MUST explicitly set `type: "exclude"`; its locators identify regions to remove from the final selection (section 7.5).
- `match` MUST reference an existing `match.id`; a rule belongs to exactly one match.
- `enabled: false` skips the rule during evaluation for both rule types. Omitted or `true` means enabled. This is the rule author's default state; consumer UI toggles are outside the RuleList.
- `semantics` is required for match rules: a non-empty array; order is insignificant and duplicates are ignored (section 4). Exclude rules MUST NOT include `semantics`.
- `locators` are required for both rule types and are tried in declaration order; the first locator producing at least one element wins and all matched elements are kept (section 7).
- `exclude` is optional for match rules. All exclude Locators are evaluated and their results unioned; only elements equal to or contained by elements matched by the rule's `locators` are kept as excluded subregions (section 7.4). Exclude rules MUST NOT include `exclude`.
- `context` is optional for both rule types. Omitted means the rule's locators run in the implicit main-document Context (section 6).
- A RuleList containing only exclude rules is valid as long as `rules` is non-empty.
- Validation reports invalid `type` values and forbidden `semantics` or `exclude` fields on exclude rules as `invalid-rule-list`; missing or empty `locators` are reported as `invalid-locator`.

### 3.5 Locator

```text
Locator
 ├─ name            (MAY, non-empty string)
 ├─ type            (REQUIRED, "css" | "xpath")
 ├─ value           (REQUIRED, non-empty string)
 └─ options         (MAY, object; no core options are defined for css/xpath)
```

- `css`: CSS selector string targeting Selectors Level 4, with Level 3 as required baseline; results are elements in document order, deduplicated. Unsupported newer selector features report `invalid` (or `unsupported` if the consumer capability cannot parse them).
- `xpath`: XPath 1.0 expression evaluated against the Context root node; accepts Element results only, deduplicated in document order; syntax/evaluation errors produce `invalid`.
- `attribute`, `text`, `role`, `regex`, and extension Locator types are not part of the core 1.0 draft.
- Locator `name` is only a readable identifier used in results/diagnostics. If omitted, the readable identifier is `value` (compact JSON if `value` is not a string).

### 3.6 ContextStep

```text
ContextStep
 ├─ type            (REQUIRED, "shadow" | "frame")
 └─ find            (REQUIRED, non-empty Locator array, ordered fallback)
```

- `context` is an ordered array of steps entered from outer to inner. Single-level Shadow or iframe contexts still use a one-item array.
- `find` is evaluated in the parent Context to locate Shadow Host elements (`shadow`) or iframe/frame elements (`frame`).
- `find` matches may yield multiple host elements; all successful roots are used as separate Context roots for the rule's `locators`.
- No Context IDs or parent references are used.

### 3.7 IDs and References

- `match.id` MUST match `^[a-z0-9][a-z0-9._-]{0,63}$` and be unique within the RuleList.
- `rule.name` is any non-empty string; it MUST be unique within the same `match` across match and exclude rules.
- `rule.match` MUST reference an existing `match.id`.
- `context.find` and `locators` are ordered fallback arrays.
- Consumers MUST reject Rule Lists with duplicate `match.id`, duplicate `rule.name` within a match, unresolved `rule.match`, invalid rule types, exclude rules containing `semantics` or `exclude`, missing or invalid locators, invalid URL patterns, invalid semantics, or invalid Context steps.

---

## 4. Semantics

### 4.1 Semantic Names

- **Core semantics**: reserved bare short names (kebab-case) defined by this specification, such as `article`, `main-content`, `document-title`, `comments`, `code`.
- **Namespaced semantics**: `<namespace>:<name>`, where `namespace` is reverse-domain style (at least two dot-separated labels, e.g. `org.example.github`) and `name` is kebab-case, e.g. `org.example.github:diff`.

Rules:

- Core short names MUST match `^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$`; namespaced semantics MUST NOT use bare short names without a namespace.
- For match rules, `semantics` is non-empty; order is insignificant and duplicates are ignored; a match rule may have multiple semantic labels. Exclude rules MUST NOT include `semantics`.
- Semantics do not define or imply match counts or validation constraints in 1.0.
- Consumers MUST preserve unknown semantic names and match them exactly; they MUST NOT reject a RuleList because of an unknown semantic.
- 1.0 does not include semantic inheritance or vocabulary definition documents (deferred, see section 14).

### 4.2 Core Vocabulary

| Semantic name | Description |
|---|---|
| `main-content` | Main content area of the page |
| `article` | Article or post body |
| `document-title` | Main visible content title of the page (not necessarily HTML `<title>`) |
| `heading` | Section headings within content |
| `paragraph` | Body paragraphs |
| `list` | List container |
| `list-item` | List item |
| `quote` | Blockquote / quotation |
| `code` | Code block |
| `caption` | Caption text |
| `author` | Author information |
| `date` | Date information |
| `navigation` | Navigation, menus, pagination, etc. |
| `sidebar` | Sidebar |
| `advertisement` | Advertisement slot |
| `comments` | Comments area |
| `media` | Images, video, audio, charts |
| `related-content` | Related or recommended content |
| `boilerplate` | Footer, copyright, and other template content |

---

## 5. URL Matching and Match Selection

### 5.1 Matching

A match applies to a URL when at least one `include` pattern matches and no `exclude` pattern matches. Matching uses the six URL Pattern components defined in section 3.3.

Input URLs are parsed and normalized according to the WHATWG URL Standard: scheme/host case, default ports, IDN -> punycode, dot-segment resolution, percent-encoding normalization; paths remain case-sensitive. Matching semantics refer to the URL Pattern Standard; implementations may provide a compatibility layer.

### 5.2 Specificity and Selection

Using URL Pattern comparison semantics, components are compared in order `protocol -> hostname -> port -> pathname -> search -> hash`: literal > named parameter > wildcard; within the same kind, more specific patterns rank higher. When a match has multiple `include` patterns, the highest specificity among patterns matching the URL is used.

1. Collect all matches whose URL condition passes.
2. Sort by URL specificity descending.
3. If the top position is unique, that match wins; other matched matches report `match-superseded` (`severity: info`).
4. If the top position is tied, report `match-conflict`; array order MUST NOT be used as a fallback, and the evaluation result has no `match_id` and no rule results.

There is no `priority` field. Only rules referencing the winning match (and not disabled) are evaluated.

---

## 6. Contexts and Entry

### 6.1 Main Document and Additional Contexts

The main document `document` is the implicit root Context for every rule. Rules without `context` evaluate their locators directly in the main document.

Rules with `context` declare an ordered array of steps entered from outer to inner:

1. `shadow`: locate Shadow Host element(s) in the current Context and enter their Shadow Roots;
2. `frame`: locate iframe/frame element(s) in the current Context and enter their documents.

The step's `find` is an ordered Locator fallback array resolved in the current Context. If `find` matches multiple hosts, each accessible root becomes a separate Context root for the rule's `locators`.

### 6.2 Failure Semantics

- `find` matches no host -> rule status `not-found`, diagnostic `context-not-found`.
- Shadow Root is Closed or iframe is cross-origin/inaccessible -> rule status `unavailable`, diagnostic `context-unavailable`.
- Host exists but boundary is not ready -> rule status `pending`.
- Environment does not support the boundary capability -> rule status `unsupported`.
- Invalid context configuration or locator evaluation error -> rule status `invalid`, diagnostic `invalid-context` / `invalid-locator`.
- An environment may provide boundary-resolution capabilities for Closed Shadow Roots or preloaded iframes through an implementation-level adapter (such as the official library's `contextAdapter`); the specification defines only statuses and failure semantics.

---

## 7. Locators and Validation

### 7.1 Ordered Fallback

Each rule's `locators` are executed in declaration order:

1. A Locator produces a candidate element set (document order, deduplicated).
2. The first Locator that produces at least one element wins and provides `matched_locator` (Locator `name`, or `value` when `name` is omitted).
3. All elements matched by that Locator are kept (one-to-many is allowed); no quantity range validation is applied.
4. Later Locators need not run when an earlier one matches.
5. If all Locators fail, the rule status follows fixed precedence: `invalid` > `not-found`.

### 7.2 `css`

- `value`: CSS selector string.
- Targets Selectors Level 4, with Level 3 as required baseline; returns matching elements in document order, deduplicated.
- Unsupported newer selector features report `unsupported`/`invalid` and MUST NOT be silently ignored.

### 7.3 `xpath`

- `value`: XPath 1.0 expression.
- Evaluated against the Context root node; accepts only Element node results; deduplicated in document order; syntax/evaluation errors produce `invalid`.

No other core Locator types are defined in 1.0.

### 7.4 `exclude`

For a match rule, `exclude` is an optional array of Locators on the Rule. It declares subregions inside the rule's matched elements that should not be processed (for example, a username inside a profile area). Exclude rules use `type: "exclude"` and page-level exclusion semantics instead (section 7.5).

- All `exclude` Locators are evaluated in the same Context roots as the rule and their matched nodes are unioned (not fallback; an empty result from one Locator does not stop later Locators).
- Only nodes equal to or contained by an element matched by the rule's `locators` are kept. Exclude matches outside the rule's matched elements (for example, an ancestor or an unrelated element elsewhere in the document) are ignored.
- An exclude match equal to a matched element excludes that matched element's entire subtree.
- Valid `exclude` evaluation does not change the rule's `status` or `matched_count`; excluded elements are returned at runtime in `excluded_by_rule` so consumers can skip those subtrees.
- If an `exclude` Locator is invalid or fails evaluation, the rule status is `invalid` with `invalid-locator`; exclusion conditions MUST NOT be silently ignored.
- `exclude` applies only to its own match rule and its own matched elements; it does not affect other rules or page regions outside the matched elements.

### 7.5 Page-level exclusion (`type: exclude`)

A rule with explicit `type: "exclude"` declares page-level exclusion regions rather than content regions. It uses `locators` (and optional `context`) like a match rule, but MUST NOT contain `semantics` or `exclude`.

- Its locators are not restricted to elements inside other rules' matched elements. They may match any element in the page (or in the resolved Context roots), for example `aside.sidebar` outside `article.post`.
- The rule is evaluated and reported like any other rule: `status`, `matched_count`, and `matched_locator` follow sections 7.1–7.3 and 8.1. Every exclude rule result includes `type: "exclude"` in `RuleResult`.
- Valid exclude rule matches are exposed in runtime `elements_by_rule[rule.name]`. The rule's `excluded_by_rule` entry is empty; `excluded_by_rule` remains reserved for match rules' `rule.exclude`.
- `evaluatePage` does not remove excluded elements from other rules' results or from their `elements_by_rule`. It reports the exclude rule independently. Consumers combine include elements from any evaluated RuleList with page-level exclude elements from any evaluated RuleList, removing include elements equal to or contained by an excluded element. Exclusion takes precedence over inclusion. WCS core does not merge RuleLists (sections 9.1 and 11).
- An invalid exclude Locator makes the exclude rule `invalid` with `invalid-locator`; failure MUST NOT be silently ignored.

---

## 8. Statuses and Results

### 8.1 Rule Statuses

| Status | Meaning |
|---|---|
| `matched` | A Locator produced at least one element |
| `not-found` | Rule is valid and executable, but no Locator found an element (or Context find found no host) |
| `invalid` | Invalid Locator/Context/exclude configuration or evaluation error (e.g., CSS/XPath syntax error) |
| `pending` | Boundary not ready yet (waiting for loading or re-validation) |
| `unsupported` | Environment cannot perform the requested Context capability |
| `unavailable` | Required Context is inaccessible (Closed Shadow, cross-origin without permission) |

Rules with `enabled: false` are not evaluated and are omitted from `results`.

### 8.2 Result Structure

```text
EvaluationResult (serializable result)
 ├─ valid             (boolean, whether the RuleList passed validation)
 ├─ id                (string, from meta.id)
 ├─ version           (string, from meta.version)
 ├─ match_id?         (string, effective match.id; omitted when no match or conflict)
 ├─ results[]         (RuleResult array for enabled rules of effective match)
 └─ diagnostics[]     (global diagnostics)

RuleResult
 ├─ name              (rule.name)
 ├─ type?             ("exclude" for page-level exclude rules; MUST be omitted for match rules)
 ├─ status            (one of the six statuses in 8.1)
 ├─ matched_count     (integer >= 0)
 ├─ matched_locator?  (readable identifier: name or value)
 └─ diagnostics?      (rule-level Diagnostic array)

Diagnostic
 ├─ code              (REQUIRED, machine-readable)
 ├─ severity          ("error" | "warning" | "info", default "error")
 ├─ message?          (human-readable, not for machine branching)
 └─ path?             (dot/bracket path, e.g. "rules[1].locators[0]")
```

- `valid: false` results contain validation diagnostics, empty `results`, and no `match_id`.
- A match conflict omits `match_id`, returns empty `results`, and reports `match-conflict`.
- No match applies -> `valid: true`, no `match_id`, empty `results`, no diagnostics (or optional info diagnostics).
- For match rules, `RuleResult.type` MUST be omitted so existing serialized match results remain unchanged. For exclude rules, it MUST be present as `"exclude"`, including `not-found`, `invalid`, and Context failure results.
- **Runtime results** MAY additionally carry `elements_by_rule: Map<rule.name, Element[]>` and `excluded_by_rule: Map<rule.name, Element[]>` (DOM element references; runtime only, not serialized, not part of JSON Schema). `elements_by_rule` contains matched elements for both match and exclude rules; `excluded_by_rule` only contains match rules' `rule.exclude` matches.
- Serialized results MUST NOT contain non-portable node references; the official library provides `serializeEvaluationResult(result)` to remove runtime fields.
- Diagnostics MUST NOT require exposing sensitive page content.
- Consumer-side selection, overlap handling, and application of page-level exclusion are not part of the core result; consumers inspect `results`, `elements_by_rule`, and `excluded_by_rule` directly (sections 7.5 and 11).

### 8.3 Diagnostic Codes

**Validation diagnostics**:

`invalid-rule-list`, `unsupported-version`, `duplicate-id`, `duplicate-rule-name`, `unresolved-reference`, `invalid-url-pattern`, `invalid-semantic`, `invalid-locator`, `invalid-context`.

**Evaluation diagnostics**:

`match-conflict`, `match-superseded`, `invalid-locator`, `invalid-context`, `context-not-found`, `context-unavailable`.

**Consumer / distribution diagnostics**:

`resource-limit-exceeded`, `invalid-update-metadata`, `integrity-mismatch`, `subscription-conflict`.

Third-party diagnostic codes SHOULD use a namespace prefix.

---

## 9. Rule Sources, Subscriptions, and Updates

### 9.1 Sources

Rules may come from builtin, subscription, or local sources. Source kind is provenance only and does not automatically replace or override rules from another source.

Page-level exclusion rules (`type: "exclude"`) are evaluated independently per RuleList. Source kind does not prevent a consumer from applying exclude rules from one RuleList (for example a local RuleList) to the final selection assembled from include rules of another RuleList (for example a subscription). WCS core does not merge RuleLists or resolve cross-RuleList conflicts; consumers define overlay order and apply page-level exclusion to the final selection (sections 7.5 and 11).

### 9.2 RuleList Subscription

A subscription URL returns a complete `RuleList` over HTTP or HTTPS. There is no separate subscription manifest in 1.0.

- Subscription URLs use `http://` or `https://`.
- Consumers decide when and how to fetch subscriptions, whether to accept changes, how to handle HTTP transport, and how to resolve conflicts between sources.
- The specification does not define polling frequency, scheduling, caching, transport implementation, update comparison, confirmation, or replacement policy.
- Consumers that track locked RuleLists may record source URL, `meta.id`, `meta.version`, the SHA-256 digest of raw bytes, and optional `meta.update_url` / `meta.download_url`. Consumers may use diagnostics such as `integrity-mismatch` and `subscription-conflict` according to their own policy.

### 9.3 Update Metadata (`wcs-update/1.0`)

`meta.update_url`, when present, returns a small update metadata object:

```json
{
  "format": "wcs-update/1.0",
  "meta": {
    "id": "org.example.rules",
    "version": "1.1.0",
    "title": "Example Rule List",
    "description": "Rules for example sites",
    "update_url": "https://rules.example.org/update.json",
    "download_url": "https://rules.example.org/latest.json"
  },
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
}
```

Fields:

- `format` (REQUIRED): `"wcs-update/1.0"`;
- `meta` (REQUIRED): same structure as RuleList `meta` (section 3.2); `meta.id` identifies the RuleList described by the update metadata, and `meta.version` is the SemVer 2.0.0 version of the available RuleList;
- `sha256` (REQUIRED): 64 lowercase hex characters, SHA-256 of the raw downloaded RuleList bytes.

WCS defines only this data shape. Consumers decide whether and how to check for updates, compare versions, verify `sha256`, confirm replacement, and handle failures. A RuleList MAY omit `update_url` and `download_url`; consumers may use the subscription URL or local data instead. Full distribution behavior is deferred to an optional Distribution Profile (section 14).

---

## 10. Security Considerations

This section is non-normative. WCS defines a declarative data format; it does not define transport security, trust, update policy, or sandboxing.

- WCS data has no executable fields. Implementations should treat all WCS strings as data, never as executable code.
- Consumers are responsible for deciding which URL schemes to allow, whether to fetch remote RuleLists, how to handle credentials and transport security, and which sources to trust.
- Consumers are responsible for enforcing their own resource limits, safe parsing, validation, and update/replacement policy.
- Diagnostics and logs are produced by consumers; consumers decide how to avoid exposing sensitive content.

---

## 11. Consumer Processing Boundary

WCS core defines only what content regions and page-level exclusion regions exist and whether they can be located. The following are consumer responsibilities and are not part of RuleList data or `evaluatePage`:

- filtering `results` by `semantics`, `name`, `type`, or `status`;
- skipping DOM elements/subtrees listed in runtime `excluded_by_rule`;
- applying page-level exclude rules (`results[].type === "exclude"`) from any evaluated RuleList to the final selection: remove include elements equal to or contained by elements in `elements_by_rule[excludeRule.name]`; exclusion takes precedence over inclusion;
- combining selections from multiple RuleLists, for example applying local exclude rules to a subscription selection; WCS core does not merge RuleLists;
- excluding specific rules or DOM elements/subtrees from processing;
- handling overlap between rules (outermost/innermost/priority strategies);
- deciding whether and how to check for updates, fetch subscription/update URLs, verify digests, handle conflicts, and replace locked RuleLists;
- deciding transport/security policy, credential handling, and trust in rule sources;
- deciding processing order and mapping elements to translation, reading, or other actions.

Consumers MUST NOT silently treat an invalid RuleList or failed required context as successful whole-page content; failures should be reported through `results[].status` and diagnostics.

---

## 12. JSON Binding

- 1.0 specifies only the JSON data format; authoring formats such as YAML are converted by external tools and are outside this specification.
- Standard fields use `snake_case`; IDs and semantic names are case-sensitive; date-times use RFC 3339 strings; JSON Rule Lists MUST be UTF-8.
- Numbers MUST NOT be replaced by strings. For the same format version, Rule Lists MUST NOT contain unknown fields; unknown fields in a newer minor format version are handled according to sections 2.2 and 13.
- The JSON Schema for this draft is published at `https://raw.githubusercontent.com/lete114/web-content-scope/main/schema/wcs.schema.json`; Rule Lists MAY use `$schema` to point to it.

---

## 13. Versioning and Conformance

- The draft format identifier is `wcs/1.0-draft`; the final version is `wcs/1.0`; consumers MUST reject unknown major versions.
- RuleList versions use SemVer, independent of the format version.
- Within the same major version, MUST NOT make incompatible changes; compatible evolution allows only: new optional fields, new optional enum values (consumers that do not recognize them must report unavailable or ignore them), new namespaced semantics/diagnostics, and new core semantic names.
- Unknown minor versions (e.g., a 1.0 consumer seeing `wcs/1.1`): if only optional content was added, the consumer MAY continue; if it cannot guarantee semantics, it MUST report `unsupported-version` or mark affected rules unavailable, and MUST NOT silently misinterpret.
- The core status enum stays stable within the same major version; status details for advanced capabilities are expressed through diagnostics.
- Consumers MUST: validate structure and references; select the effective match per section 5; report resolution and validation results separately; preserve unknown semantic names; never execute arbitrary code; output stable statuses and diagnostic codes; produce deterministic results for the same input.
- When document-level structure is invalid, the consumer MUST reject the affected RuleList or rules and MUST NOT produce apparently successful partial results without marking them.

---

## 14. Deferred from 1.0

The following are explicitly out of scope for the slim 1.0 core and may be introduced later as compatible additions or subsequent versions:

1. consumer-side selection, application of page-level exclusion, and overlap policies (kept outside core for 1.0);
2. additional core Locator types or Context types;
3. RuleList composition (`imports`) and dependency version locking;
4. explicit rule composition (`augment`);
5. semantic inheritance DAG and vocabulary definition documents;
6. namespaced extension types for Locators/Contexts (extension mechanism);
7. YAML equivalent binding;
8. the full Distribution Profile (redirect limits, rollback flow, cache keys, polling details, conditional request details, multi-source conflict details);
9. local object replacement and element patching (page-level exclusion rules are defined in sections 3.4 and 7.5);
10. catalog / bundle formats for distributing multiple RuleLists in one source;
11. digital signatures, publisher authentication, and trust systems;
12. a full diagnostic-code category registry and severity specification;
13. a full layered result structure (Context / Locator result objects);
14. standalone Conformance documentation, JSON Schema, and conformance test vectors (release deliverables, not part of this slim draft).

---

## Appendix A. Complete Example

```json
{
  "$schema": "https://raw.githubusercontent.com/lete114/web-content-scope/main/schema/wcs.schema.json",
  "format": "wcs/1.0-draft",
  "meta": {
    "id": "org.example.news",
    "version": "1.0.0",
    "title": "Example News Rule List",
    "description": "Rules for an example news site",
    "update_url": "https://rules.example.org/update.json",
    "download_url": "https://rules.example.org/latest.json"
  },
  "matches": [
    {
      "id": "news-article",
      "include": [
        { "protocol": "https", "hostname": "news.example.org", "pathname": "/story/*" }
      ],
      "exclude": [
        { "pathname": "/story/*/settings/*" }
      ]
    }
  ],
  "rules": [
    {
      "name": "article-title",
      "match": "news-article",
      "semantics": ["document-title"],
      "locators": [
        { "name": "title-css", "type": "css", "value": "h1.post-title" }
      ]
    },
    {
      "name": "article",
      "match": "news-article",
      "semantics": ["article", "main-content"],
      "locators": [
        { "name": "body-semantic", "type": "css", "value": "main article" },
        { "name": "body-class", "type": "css", "value": "article.content" }
      ],
      "exclude": [
        { "name": "exclude-ads", "type": "css", "value": "aside.ad" }
      ]
    },
    {
      "name": "comment-body",
      "match": "news-article",
      "semantics": ["comments"],
      "context": [
        {
          "type": "shadow",
          "find": [
            { "name": "comments-host-css", "type": "css", "value": "comment-list" },
            { "name": "comments-host-fallback", "type": "css", "value": ".comments" }
          ]
        }
      ],
      "locators": [
        { "name": "comment-body-css", "type": "css", "value": ".comment-body" }
      ]
    },
    {
      "name": "exclude-sidebar",
      "type": "exclude",
      "match": "news-article",
      "locators": [
        { "name": "sidebar-css", "type": "css", "value": "aside.sidebar" }
      ]
    }
  ]
}
```

## Appendix B. Defaults Summary

| Item | Default |
|---|---|
| `$schema` | optional; author decides |
| `meta.id` / `match.id` | `^[a-z0-9][a-z0-9._-]{0,63}$`; `match.id` unique in RuleList |
| `rule.name` | required non-empty string; unique within its match across match and exclude rules |
| `rule.type` | `"match"` when omitted; `"exclude"` must be explicit |
| `rule.enabled` | `true` for both rule types |
| `rule.context` | omitted = implicit main document Context |
| `rule.semantics` | required non-empty array for match rules; forbidden for exclude rules; duplicates ignored; order insignificant |
| `rule.locators` | required for both rule types; ordered fallback; first non-empty result wins |
| `rule.exclude` | optional for match rules; forbidden for exclude rules; all locators unioned; only inside matched elements; no status/count change unless invalid |
| Page-level exclusion | exclude rule locators are not restricted to include elements; consumers remove include elements equal to or contained by excluded elements; exclusion takes precedence over inclusion |
| `RuleResult.type` | omitted for match rules; `"exclude"` for exclude rules |
| URL Pattern omitted components | `*` |
| Match selection | most specific URL match; tie -> `match-conflict` |
| `Locator.name` | optional; fallback display is `value` |
| `RuleStatus` | `matched` / `not-found` / `invalid` / `pending` / `unsupported` / `unavailable` |
| Diagnostic `severity` | `"error"` |
| Unknown fields in same format version | invalid |
