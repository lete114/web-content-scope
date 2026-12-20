# Web Content Scope (WCS) Specification 1.0

**Status:** Slim draft (for design review)  
**Version identifier:** `1.0-draft`  
**Date:** 2026-12-19  
**Normative language:** The terms MUST, MUST NOT, SHOULD, SHOULD NOT, and MAY in this document are to be interpreted as defined in RFC 2119 / RFC 8174; they have normative meaning only when written in all capitals.

> This document is the **slim core** of WCS 1.0: it keeps only what is necessary for rule authors, translation plugins, and other consumers to interoperate. Advanced features are deferred to extensions or later versions (see section 15).

---

## 1. Abstract

WCS is a declarative data format independent of browsers, plugins, and runtimes. It describes logical content regions on web pages (Scopes), their semantics, how to locate them (Locators), and the browsing context in which locating happens (Contexts).

Consumers read WCS rules, find content regions on a page, and hand them to translation, reading, read-aloud, summarization, or other processing logic. WCS defines only **what**; it does not define **how** (DOM queries, observation, caching, and UI are left to implementations).

WCS is not tied to translation or any specific product.

---

## 2. Design Principles

1. **Declarative**: Rules are data, not code. Remote rules MUST NOT execute arbitrary JavaScript or require actions such as clicking, submitting, or visiting URLs.
2. **Semantics separated from processing**: A Scope only describes "what this content is". Whether to translate, exclude, or read it aloud is decided by the consumer.
3. **Logic decoupled from the DOM**: A Scope is a logical content region, not a single DOM element; the logical tree need not match the DOM tree.
4. **Page Rule local scope**: Each page type (Page Rule) owns its own Context tree and Scope tree.
5. **Minimal core**: 1.0 provides only the core loop; advanced capabilities are deferred to extensions or later versions (section 15).

### 2.1 Base Capabilities and Extension Boundary

**Base (must be stable in 1.0)**:

- the Rule List -> Rule Set -> Page Rule -> Scope structure;
- Rule List metadata (`meta`), including optional `update_url` / `download_url`;
- multiple Rule Sets per Rule List, one per website or site family;
- Page Rule local Contexts / Scopes with a single `document` root;
- `document` / `shadow` / `frame` Contexts and `entry`;
- core Locators: `css` / `xpath` / `text` / `role` / `attribute`;
- Locator Group: `fallback`, `required`, `cardinality`, `exclude`;
- URLPattern matching, `priority`, specificity, and conflicts;
- Scope / Page Rule statuses and aggregation;
- the core semantic vocabulary and default cardinality;
- consumer selection (Semantic / Scope ID, `exclude`, overlap policies);
- direct Rule List subscriptions and `wcs-update/1.0` update metadata;
- the declarative security baseline;
- namespaced extension points for types, semantics, and diagnostics.

**Extensions (added compatibly within 1.x)**:

- new semantic names (core additions or `namespace:name` extension semantics);
- new Locator / Context types (namespaced);
- namespaced diagnostic codes;
- advanced Selection (Contextual selection, semantic inheritance);
- Rule Set Composition / `imports` / dependency locking;
- Page Rule `augment`;
- the full Distribution Profile (transport, caching, rollback, polling);
- local overrides / patching;
- signatures and trust;
- vocabulary definition documents, YAML binding, capability declarations, etc.

### 2.2 Compatibility Rules

1. Within the same major version (1.x), MUST NOT add required fields. New core fields MUST be optional so old Rule Lists remain valid.
2. Within the same major version, MUST NOT change the meaning of existing fields, statuses, semantic names, or default cardinality.
3. New Locator / Context / semantic / diagnostic names MUST use namespaces or compatible additions. Old consumers encountering unsupported extension types MUST report `unsupported` and MUST NOT crash or silently misclassify.
4. The core status enum stays small and closed. Status details for advanced capabilities are expressed through diagnostic codes, not by adding new core status values.
5. Format version `wcs/1.0` -> `wcs/1.1` allows only compatible additions. When an old consumer encounters an unknown minor version, it either handles it as unknown optional content or explicitly reports `unsupported-version`; it MUST NOT pretend to understand it.
6. The core vocabulary only grows; the default cardinality and meaning of existing semantics stay stable within the same major version.
7. Unknown fields in a newer minor format version MUST be ignored only when they are optional and do not affect core evaluation semantics; otherwise the consumer MUST report `unsupported-version`. Unknown fields in the same format version are invalid.

---

## 3. Data Model

### 3.1 Top-Level Structure

```text
RuleList
 ├─ $schema         (MAY, string, JSON Schema URL)
 ├─ format          (REQUIRED, string, e.g. "wcs/1.0-draft")
 ├─ meta            (REQUIRED, RuleListMeta)
 └─ rules           (REQUIRED, non-empty RuleSet array)

RuleListMeta
 ├─ id              (REQUIRED, globally stable Rule List identifier)
 ├─ version         (REQUIRED, SemVer 2.0.0)
 ├─ title           (SHOULD)
 ├─ description     (MAY)
 ├─ update_url      (MAY, HTTPS URL returning wcs-update/1.0 metadata)
 └─ download_url    (MAY, HTTPS URL returning the latest RuleList)
```

A RuleList contains one or more Rule Sets. Each Rule Set represents one website or site family, so a rule author can maintain a single subscription Rule List containing rules for multiple websites. `meta` describes the Rule List as a whole; its `id` and `version` identify the Rule List, while each Rule Set has its own `id` and `version`. `update_url` and `download_url` are optional distribution metadata (section 10).

### 3.2 Rule Set

```text
RuleSet
 ├─ id              (REQUIRED, globally stable identifier, unique within the Rule List)
 ├─ version         (REQUIRED, SemVer 2.0.0)
 ├─ title           (SHOULD)
 ├─ description     (MAY)
 └─ pages           (REQUIRED, non-empty PageRule array)
```

- `id` uses reverse-domain style: lowercase ASCII letters, digits, dots, and hyphens; labels MUST NOT start or end with a hyphen, e.g. `org.example.github`. It stays stable after creation and MUST be unique within the Rule List.
- `version` uses SemVer 2.0.0; semantic content changes MUST bump the version.
- Page Rule IDs are unique within the Rule Set.

### 3.3 Page Rule

```text
PageRule
 ├─ id              (REQUIRED, unique within Rule Set)
 ├─ priority        (MAY, integer, default 0)
 ├─ enabled         (MAY, boolean, default true)
 ├─ match           (REQUIRED, UrlMatch, see section 5)
 ├─ contexts        (REQUIRED, Context array, exactly one document root)
 └─ scopes          (REQUIRED, non-empty Scope array)
```

A Page Rule owns its Contexts and Scopes; cross-Page-Rule references are not supported.

### 3.4 Context

```text
Context
 ├─ id              (REQUIRED, unique within Page Rule)
 ├─ type            (REQUIRED, document | shadow | frame or an extension type)
 ├─ parent          (REQUIRED, Context ID or null)
 └─ entry           (REQUIRED for non-root, forbidden for root)
```

`entry` is a Locator Group evaluated in the direct parent Context (it has no `id`, `context`, or `required`):

```text
ContextEntry
 ├─ locators        (REQUIRED, non-empty Locator array)
 ├─ cardinality     (MAY)
 └─ exclude         (MAY)
```

### 3.5 Scope

```text
Scope
 ├─ id              (REQUIRED, unique within Rule Set)
 ├─ semantics       (REQUIRED, non-empty array of semantic names)
 ├─ parent          (MAY, Scope ID within this Page Rule or null)
 ├─ required        (MAY, boolean, default false)
 └─ groups          (REQUIRED, non-empty LocatorGroup array)
```

- `parent` expresses logical nesting (the Scope Tree) and does not have to match DOM nesting; parent and child Scopes do not automatically inherit semantics or attributes.
- `required: true` means this Scope is required for the Page Rule to succeed; default `false`.

### 3.6 Locator Group

```text
LocatorGroup
 ├─ id              (REQUIRED, unique within its Scope)
 ├─ context         (REQUIRED, Context ID within this Page Rule)
 ├─ required        (MAY, boolean, default true)
 ├─ locators        (REQUIRED, non-empty Locator array, ordered fallback)
 ├─ cardinality     (MAY, { min?: integer, max?: integer })
 └─ exclude         (MAY, Locator array)
```

Different Groups of a Scope represent different parts of it (e.g. Title Group, Body Group, Footnotes Group).

### 3.7 Locator

```text
Locator
 ├─ id              (SHOULD, unique within its Group)
 ├─ type            (REQUIRED, core type name or extension type prefix:name)
 ├─ value           (REQUIRED, type-specific)
 └─ options         (MAY, type-specific object)
```

The core type names `css`, `xpath`, `text`, `role`, `attribute` and the core Context type names `document`, `shadow`, `frame` are reserved.

### 3.8 IDs and References

- Object IDs are non-empty strings, recommended to match `^[A-Za-z0-9][A-Za-z0-9._-]*$`, and are case-sensitive.
- Full references: `RuleSetID#PageRuleID`, `RuleSetID#ScopeID`; unqualified IDs MAY be used within the same Rule Set.
- Rule Set IDs MUST be unique within the Rule List; Page Rule IDs and Scope IDs MUST be unique within their Rule Set.
- Consumers MUST reject Rule Lists with duplicate IDs, dangling references, invalid enum values, a Context Tree that is not single-rooted or is disconnected or cyclic, or a cyclic Scope Tree.

---

## 4. Semantics

### 4.1 Semantic Names

- **Core semantics**: reserved bare short names (kebab-case) defined by this specification, such as `article`, `main-content`, `document-title`, `comments`, `code`.
- **Extension semantics**: `<namespace>:<name>`, where `namespace` is a reverse-domain style identifier (at least two dot-separated labels, e.g. `org.example.github`) and `name` is kebab-case, e.g. `org.example.github:diff`.

Rules:

- Core short names MUST match `^[a-z][a-z0-9]*(-[a-z0-9]+)*$`; extensions MUST NOT use bare short names.
- Extension semantic names MUST have the form `<namespace>:<name>`.
- A Scope's `semantics` is non-empty; order is insignificant and duplicates are ignored; a Scope may have multiple semantic labels.
- Consumers MUST preserve unknown semantic names and match them exactly; they MUST NOT reject a Rule List because of an unknown semantic.
- 1.0 does not include semantic inheritance or vocabulary definition documents (deferred, see section 15).

### 4.2 Core Vocabulary and Default Cardinality

| Semantic name | Default cardinality | Description |
|---|---|---|
| `main-content` | `min: 1` | Main content area of the page |
| `article` | `min: 1` | Article or post body |
| `document-title` | `min: 0, max: 1` | Main content title of the page (not necessarily HTML `<title>`) |
| `heading` | `min: 0` | Section headings within content |
| `paragraph` | `min: 0` | Body paragraphs |
| `list` | `min: 0` | List container |
| `list-item` | `min: 0` | List item |
| `quote` | `min: 0` | Blockquote / quotation |
| `code` | `min: 0` | Code block |
| `caption` | `min: 0` | Caption text |
| `author` | `min: 0` | Author information |
| `date` | `min: 0` | Date information |
| `navigation` | `min: 0` | Navigation, menus, pagination, etc. |
| `sidebar` | `min: 0` | Sidebar |
| `advertisement` | `min: 0` | Advertisement slot |
| `comments` | `min: 0` | Comments area |
| `media` | `min: 0` | Images, video, audio, charts |
| `related-content` | `min: 0` | Related or recommended content |
| `boilerplate` | `min: 0` | Footer, copyright, and other template content |

---

## 5. URL Matching and Page Rule Selection

### 5.1 `match`

```json
"match": {
  "url": {
    "include": [
      { "protocol": "https", "hostname": "github.com", "pathname": "/:owner/:repo" }
    ],
    "exclude": [
      { "pathname": "/:owner/:repo/settings/*" }
    ]
  }
}
```

- `include` is non-empty; `exclude` is optional. Matching any `include` pattern passes; matching any `exclude` pattern rejects (exclude takes precedence).
- Each pattern is a WHATWG URL Pattern component object: `protocol`, `username`, `password`, `hostname`, `port`, `pathname`, `search`, `hash`, and optional `base_url`.
- Omitted components default to URLPattern `*`: **query strings and fragments are ignored by default**; only an explicit `search` / `hash` constrains them.
- Named parameters, wildcards, and `?` / `+` modifiers follow the URL Pattern Standard; no custom syntax is invented.
- Page features (DOM state, etc.) are not part of the 1.0 core.

### 5.2 Normalization

Input URLs are parsed and normalized according to the WHATWG URL Standard: scheme/host case, default ports, IDN -> punycode, dot-segment resolution, percent-encoding normalization; paths remain case-sensitive. Matching semantics refer entirely to the URL Pattern Standard; implementations may provide a compatibility layer.

### 5.3 Specificity

Using URL Pattern Standard pattern comparison semantics, components are compared in order `protocol -> username -> password -> hostname -> port -> pathname -> search -> hash`: literal > named parameter > wildcard; within the same kind, longer and more specific patterns rank higher. When a Page Rule has multiple `include` patterns, the highest specificity among patterns matching the URL is used.

### 5.4 Multiple Matching Page Rules

All Rule Sets in the Rule List participate in matching; a Rule Set does not isolate URL matching to its own pages.

1. Skip rules with `enabled: false`.
2. Sort by `priority` descending, then URL specificity descending.
3. If the top position is unique, that rule wins; other matched rules report `rule-superseded`.
4. If the top position is tied, report `rule-conflict`; document order MUST NOT be used as a fallback.

**Multiple Page Rules do not stack automatically.** 1.0 does not define explicit composition (`augment` is deferred).

---

## 6. Contexts and Entry

### 6.1 Types and Tree Constraints

The core defines only three Context types:

- `document`: the top-level page document;
- `shadow`: a Shadow DOM root;
- `frame`: a nested document context (iframe / frame).

Extension types MUST use a namespace prefix (e.g. `acme:canvas`). Each Page Rule's `contexts` MUST satisfy:

1. exactly one root Context: `type: "document"`, `parent: null`, and no `entry`;
2. every other Context has exactly one `parent` pointing to a Context within the same Page Rule;
3. all Contexts are reachable from the root, with no cycles or isolated nodes;
4. Contexts have no semantic labels and do not declare access permissions.

### 6.2 Entry Semantics

- A `shadow` entry matches Shadow Host elements; a `frame` entry matches `iframe` / `frame` elements.
- One entry may match multiple host elements, so one Context node may correspond to multiple root nodes (e.g. multiple comment component instances).
- Locators inside a Context are evaluated in each root separately; results are merged in document order and deduplicated.
- Entry failure semantics: host not found -> `not-found`; host exists but Closed Shadow / cross-origin without permission -> `unavailable`; type or Locator unsupported -> `unsupported`; invalid entry configuration or cardinality violation -> `invalid`; host present but boundary not ready -> `pending`.
- Dynamic Shadow Root / iframe recreation triggers re-resolution through the `changed` event in section 8.4.
- An environment may provide boundary-resolution capabilities for Closed Shadow Roots, preloaded iframes, etc. through an implementation-level adapter (such as the official library's `contextAdapter`); the specification defines only statuses and failure semantics.

---

## 7. Locators and Validation

### 7.1 Core Locator Types

#### `css`

- `value`: CSS selector string; `options` has no core keys.
- Targets Selectors Level 4, with Level 3 as the required baseline; returns matching elements in document order, deduplicated.
- Unsupported newer selector features report `unsupported` and MUST NOT be silently ignored.

#### `xpath`

- `value`: XPath 1.0 expression; `options` has no core keys.
- Evaluated against the Context root node; accepts only Element node results; deduplicated in document order; syntax/evaluation errors produce `invalid`.

#### `text`

- `value`: the text string to match.
- `options`:

| Key | Type | Default | Meaning |
|---|---|---|---|
| `mode` | `"exact"` \| `"contains"` | `"exact"` | Exact or substring match |
| `caseSensitive` | boolean | `true` | Whether matching is case-sensitive |
| `prefix` / `suffix` | string | none | Text immediately before/after the match within the parent element's normalized text |

- Normalized text: collapse whitespace and trim the element's `textContent`; independent of visibility or layout.
- `prefix` / `suffix` are evaluated for each match occurrence within the parent element's normalized text; when the matched element has no parent element, the Context root's normalized text is used.
- If descendants of an element also match, keep only the deepest matching elements; results are deduplicated in document order.

#### `role`

- `value`: ARIA role string.
- `options`: `name` (accessible name), `nameMatch` (`"exact"` \| `"contains"`, default `"exact"`).
- Matches the computed WAI-ARIA role and accessible name. Accessible name computation uses `aria-labelledby`, `aria-label`, native naming (`<label>`, `alt`, button/input value), visible text content, then the `title` attribute; elements with `hidden` or `aria-hidden="true"` are excluded from name-from-content.
- If the environment cannot compute the accessible name, report `unsupported`, not `not-found`.

#### `attribute`

- `value`: object `{ name, operator?, value?, caseSensitive? }`.
- `operator`: `"exists"` (default) \| `"equals"` \| `"includes"` \| `"prefix"` \| `"suffix"` \| `"contains"`; `value` is required unless the operator is `exists`.
- Returns elements having the attribute, in document order, deduplicated.

Extension Locator types MUST have the form `<prefix>:<name>`; their semantics are defined by the extension. Unsupported extension types report `unsupported`.

### 7.2 Ordered Fallback

Each Group always executes `locators` in declaration order:

1. A Locator produces a candidate set (DOM order, deduplicated).
2. Apply `exclude` and `cardinality` validation.
3. The first Locator that passes validation wins (record `winningLocatorId` or index).
4. Later Locators need not run.
5. If all fail, the Group failure reason follows a fixed precedence: `unsupported` > `unavailable` > `invalid` > `not-found`.

### 7.3 `exclude`

`exclude` is an array of Locators evaluated in the same Context; before validation, matched nodes and their entire subtrees are removed from the candidate set. If `exclude` cannot be evaluated, the Group reports `unsupported` / `unavailable` / `invalid`; exclusion conditions MUST NOT be ignored. `exclude` applies only to its own Group.

### 7.4 `cardinality` and Semantic Default Cardinality

Effective cardinality of a Group:

1. If the Group declares `cardinality`, use it.
2. Otherwise take the intersection of the default cardinalities of all Scope semantics (`min` is the maximum, `max` is the minimum; defaults `min: 0`, `max: unbounded`; an empty intersection makes the configuration `invalid`).
3. Otherwise `{ min: 0, max: unbounded }`.

Validation rules (`count` is the number of candidates after exclude):

- `count = 0`: if `max = 0` then `matched`; otherwise the Group is `not-found`;
- `count > 0` and `count < max(1, min)` -> `invalid` (`cardinality-insufficient`);
- `max` defined and `count > max` -> `invalid` (`cardinality-exceeded`; also report `ambiguous-match` when `max = 1`);
- otherwise `matched`.

A Locator may match multiple elements (One-to-Many) and MUST preserve DOM order; results are deduplicated within a Group; different Groups keep their own results. The core defines no `weight` or confidence score.

---

## 8. Statuses and Results

### 8.1 Public Statuses

Only Scope and Page Rule statuses are public; Group/Locator process states are internal and exposed through diagnostics.

**Scope statuses**:

| Status | Meaning |
|---|---|
| `matched` | All required Groups succeeded, and all optional Groups succeeded or do not exist |
| `partial` | All required Groups succeeded, but at least one optional Group failed |
| `not-found` | Rule is valid and executable, but no required Group matched (the page has no such region) |
| `invalid` | Some required Groups succeeded and some were not found, or any required Group failed validation/ambiguity/cardinality, or the configuration is invalid |
| `pending` | No final trustworthy result yet (waiting for loading or re-validation) |
| `unsupported` | Consumer/environment does not support a required Locator, Context type, or extension capability |
| `unavailable` | A required Context is inaccessible (Closed Shadow, cross-origin without permission) |
| `not-evaluated` | Not selected, Page Rule not applicable, or not computed |

**Page Rule statuses**:

| Status | Meaning |
|---|---|
| `not-applicable` | URL condition does not match |
| `matched` | URL matches and all required Scopes are `matched` |
| `partial` | URL matches, all required Scopes succeeded, but at least one is `partial` |
| `invalid` | URL matches, but a required Scope is `not-found` or `invalid` |
| `pending` | A required Scope is `pending` |
| `unsupported` | A required Scope is `unsupported` |
| `unavailable` | A required Scope is `unavailable` |

### 8.2 Scope Aggregation

Let R be the set of required Groups and O the set of optional Groups:

1. Any `invalid` in R -> Scope `invalid`.
2. Otherwise any `unsupported` in R -> `unsupported`; any `unavailable` -> `unavailable`.
3. Otherwise any `pending` in R, or (all R succeeded and any `pending` in O) -> `pending`.
4. Otherwise R non-empty and all `not-found` -> `not-found`.
5. Otherwise some `not-found` in R (while some required Group succeeded) -> `invalid`.
6. Otherwise (all R succeeded or R is empty):
   - R is empty and no Group succeeded -> `not-found`;
   - any failure in O -> `partial`;
   - otherwise -> `matched`.

### 8.3 Page Rule Aggregation

1. URL does not match -> `not-applicable`.
2. Let R be the set of required Scopes (`required: true`):
   - any `invalid` in R -> `invalid`;
   - otherwise any `unsupported` -> `unsupported`; any `unavailable` -> `unavailable`;
   - otherwise any `pending` -> `pending`;
   - otherwise any `not-found` -> `invalid`;
   - otherwise any `partial` -> `partial`;
   - otherwise all `matched` -> `matched`.
3. When R is empty, a URL match yields `matched`; optional Scope statuses are reported only in their own results.

### 8.4 `changed` Event

When the DOM changes, an SPA route changes, or a Shadow Root / iframe is recreated, the consumer emits a `changed` semantic event, marks affected Scopes / Page Rules as `pending`, and re-validates. The specification does not define observation mechanisms, debouncing, or scheduling; automatic retry/repair is an implementation strategy. When a rule becomes invalid, the consumer MUST NOT silently fall back to whole-page processing.

### 8.5 Result Structure

```text
EvaluationResult (serializable result)
 ├─ rule_list_valid    (boolean, whether the Rule List passed validation)
 ├─ rule_list_id / rule_list_version
 ├─ rule_set_id? / rule_set_version? (Rule Set of the effective Page Rule)
 ├─ source?            (optional provenance: builtin | subscription | local)
 ├─ page_rule_results[]
 ├─ scope_results[]    (top-level summary for consumers)
 ├─ processing_scopes[] (Scope IDs after selection and overlap policy, in order)
 └─ diagnostics[]

PageRuleResult
 ├─ rule_set_id / page_rule_id / status / selected
 ├─ scopes[]           ({ scope_id, status, matched_node_count, winning_locator_ids?, diagnostics? })
 └─ diagnostics[]

ScopeResult
 ├─ scope_id / status / matched_node_count
 ├─ winning_locator_ids?
 └─ diagnostics?

Diagnostic
 ├─ code               (REQUIRED, machine-readable)
 ├─ severity           ("error" | "warning" | "info", default "error")
 ├─ message?           (human-readable, not for machine branching)
 ├─ object_id?         (related object ID)
 └─ path?              (Rule List path)
```

- Only effective Page Rules are output (`selected: true`); superseded matching rules are reported through `rule-superseded`.
- `processing_scopes` contains only Scopes that still have nodes after selection, `exclude`, and overlap policy, in selection order; under `per-scope`, identical nodes belong to the first Scope in selection order.
- **Runtime results** MAY additionally carry `elements_by_scope: Map<scope_id, Element[]>` (DOM element references; runtime only, not serialized, not part of JSON Schema).
- Serialized results MUST NOT contain non-portable node references; the official library provides `serializeEvaluationResult(result)` to remove runtime fields.
- Diagnostics MUST NOT require exposing sensitive page content.

### 8.6 Core Diagnostic Codes

**Core validation / evaluation diagnostics** (emitted by `validateRuleList()`, `evaluatePage()`, and pure metadata validators):

`invalid-rule-list`, `duplicate-id`, `unresolved-reference`, `cycle-detected`, `unsupported-version`, `invalid-semantic`, `invalid-cardinality`, `invalid-url-pattern`, `unsupported-locator`, `unsupported-context`, `rule-conflict`, `rule-superseded`, `cardinality-exceeded`, `cardinality-insufficient`, `ambiguous-match`, `context-unavailable`, `context-not-found`, `selection-invalid`, `invalid-update-metadata`.

**Consumer / distribution diagnostics** (emitted by consumers outside the pure evaluation library):

- `resource-limit-exceeded` — a consumer-enforced resource limit is exceeded (section 11);
- `integrity-mismatch` — fetched bytes do not match the locked or advertised digest (section 10);
- `subscription-conflict` — multiple subscription sources disagree on the same `meta.id` (section 10).

Unsupported extension Locator / Context types report `unsupported-locator` / `unsupported-context`. Extension diagnostic codes MUST use a namespace prefix.

---

## 9. Consumer Selection and Overlap Handling

### 9.1 ScopeSelection

```text
ScopeSelection
 ├─ semantic        (MAY, array of semantic names)
 ├─ scope_ids       (MAY, array of full references)
 ├─ exclude         (MAY, { semantic?: semantic names, scope_ids?: full references })
 └─ overlap_policy  ("per-scope" | "outermost" | "innermost" | "priority", default "per-scope")
```

- At least one of `semantic` or `scope_ids` MUST be provided.
- Semantic selection matches exact semantic names (core short names or `namespace:name`); Scope ID selection matches exact Scope IDs.
- `exclude` takes precedence over include.
- Unselected Scopes have status `not-evaluated` (consumers may skip computing them).
- Selection order: effective Page Rule order -> Scope Tree pre-order traversal (parent first, declaration order); duplicates are removed.

### 9.2 Processing Policies

Only selected Scopes with status `matched` / `partial` contribute nodes; `exclude` applies before overlap handling, removing excluded Scope elements and their subtrees from the processing set.

| Policy | Semantics |
|---|---|
| `per-scope` | Each selected Scope is processed independently; identical nodes belong only to the first Scope in selection order and are processed once |
| `outermost` | Outer Scopes win; nodes contained by another selected Scope are dropped |
| `innermost` | Only the deepest nodes are processed; nodes that are ancestors of another selected node are dropped |
| `priority` | In selection order, higher-priority Scopes own overlapping nodes |

---

## 10. Rule Sources, Subscriptions, and Updates

### 10.1 Sources

Rules come from three source kinds: `builtin`, `subscription`, and `local` (imported files count as local). A source indicates provenance only; it does not automatically replace or override definitions from another source. Consumers MAY include `source` in `EvaluationResult` when known.

### 10.2 Rule List Subscription

A subscription URL returns a complete `RuleList` over HTTPS. The Rule List may contain multiple Rule Sets for multiple websites or site families. There is no separate subscription manifest in 1.0.

- Subscription URLs MUST use `https://` and MUST NOT contain credentials.
- Consumers record the locked Rule List identity and integrity data: source URL, `meta.id`, `meta.version`, the SHA-256 digest of the raw Rule List bytes, and optional `meta.update_url` / `meta.download_url`.
- Content under the same `(meta.id, meta.version)` MUST be immutable. If a re-fetched Rule List has the same ID and version but a different digest, report `integrity-mismatch` and keep the last valid version.
- When a newer version is found, it is only a notice; upgrading requires user/author confirmation. Consumers MUST NOT silently replace a locked version.
- On fetch, digest, or validation failure, keep the last valid version and expose the error; offline use MAY fall back to the last locked version.
- Multiple subscription sources providing the same `meta.id` with different versions or digests report `subscription-conflict`; the user chooses explicitly.
- The specification does not define polling frequency, scheduling, caching, or transport implementation. Consumers decide when to check (for example, a manual action or a low-frequency check on startup) and MAY use HTTP conditional requests (`If-None-Match` / `If-Modified-Since`) when the server supports them.

### 10.3 Update Metadata (`wcs-update/1.0`)

`meta.update_url`, when present, returns a small update metadata object:

```json
{
  "format": "wcs-update/1.0",
  "id": "org.example.rules",
  "version": "1.1.0",
  "download_url": "https://rules.example.org/latest.json",
  "sha256": "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
  "updated": "2026-12-19T00:00:00Z",
  "notes": "Updated GitHub and MDN rules"
}
```

Fields:

- `format` (REQUIRED): `"wcs-update/1.0"`;
- `id` (REQUIRED): MUST equal the installed Rule List's `meta.id`;
- `version` (REQUIRED): SemVer 2.0.0 of the available Rule List; compare with the locked `meta.version`;
- `download_url` (REQUIRED): HTTPS URL returning the full `RuleList`;
- `sha256` (REQUIRED): 64 lowercase hex characters, SHA-256 of the raw downloaded Rule List bytes;
- `updated` (MAY): RFC 3339 date-time;
- `notes` (MAY): human-readable release notes.

Update flow:

1. Request `meta.update_url` (or re-fetch the subscription URL when no `update_url` is present).
2. Validate the update metadata; invalid data reports `invalid-update-metadata`. If `id` does not match the installed `meta.id`, reject the notice.
3. Compare `version` using SemVer ordering. Equal or older versions do not update. A newer version is only a notice.
4. After user/author confirmation, request `download_url` (or the subscription URL).
5. Compute the SHA-256 of the raw bytes and compare with the expected digest; mismatch reports `integrity-mismatch`.
6. Parse and validate the Rule List with `validateRuleList`; confirm `meta.id` and `meta.version` match the notice.
7. Replace the locked Rule List atomically. On any failure, keep the previous valid version.

A Rule List MAY omit `update_url` and `download_url`; in that case consumers can re-fetch the subscription URL and compare `meta.version` and the raw byte digest. Full transport, redirect, rollback, and cache rules are deferred to an optional Distribution Profile (section 15).

---

## 11. Security

- Rules are pure declarative data: consumers MUST NOT execute WCS strings as scripts; rules MUST NOT require clicking, submitting forms, visiting arbitrary URLs, or reading local files or credentials.
- Consumers MUST enforce finite resource limits (Rule List size, object count, Locator count, recursion depth, string length, evaluation budget); exceeding limits reports `resource-limit-exceeded`.
- Remote fetching is allowed only for user-configured subscription URLs and the HTTPS URLs declared in their `meta.update_url` / `meta.download_url` and update metadata; parsing rules MUST NOT access other network addresses or local resources.
- Subscription and update URLs MUST NOT contain credentials; diagnostics MUST NOT expose credentials or sensitive page content.
- If YAML is handled by tooling, it MUST be parsed safely; the 1.0 data format only specifies JSON (section 13).

---

## 12. Extension Points

- The 1.0 core does not define free-form `extensions` containers. Standard additions within 1.x are introduced as optional fields in a compatible minor format version (section 14).
- Extension Locator / Context types use `<prefix>:<name>`; core type names are reserved.
- Extension semantic names use `<namespace>:<name>`; extension diagnostic codes MUST use a namespace prefix.
- Extensions MUST NOT change core field definitions or add core status values; extension failures map to core statuses (`unsupported` / `unavailable` / `invalid`) plus namespaced diagnostic codes.
- Consumers encountering unsupported extension Locator / Context types MUST report `unsupported` and MUST NOT silently ignore required conditions.
- 1.0 does not define a `requires` extension-requirement protocol or `ConsumerCapabilities` negotiation (deferred, see section 15).

---

## 13. JSON Binding

- 1.0 specifies only the JSON data format; authoring formats such as YAML are converted by external tools and are outside this specification.
- Standard fields use `snake_case`; IDs and semantic names are case-sensitive; date-times use RFC 3339 strings; JSON Rule Lists MUST be UTF-8.
- Numbers MUST NOT be replaced by strings. For the same format version, Rule Lists MUST NOT contain unknown fields; unknown fields in a newer minor format version are handled according to sections 2.2 and 14.
- The JSON Schema for this draft is published at `https://raw.githubusercontent.com/lete114/web-content-scope/main/schema/wcs.schema.json`; Rule Lists MAY use `$schema` to point to it.

---

## 14. Versioning and Conformance

- The draft format identifier is `wcs/1.0-draft`; the final version is `wcs/1.0`; consumers MUST reject unknown major versions.
- Rule Set versions use SemVer, independent of the format version; core vocabulary version follows the format major version.
- Within the same major version, MUST NOT make incompatible changes; compatible evolution allows only: new optional fields, new optional enum values (consumers that do not recognize them must report unavailable or ignore them), new namespaced types/semantics/diagnostics, and new core semantic names.
- Unknown minor versions (e.g. a 1.0 consumer seeing `wcs/1.1`): if only optional content was added, the consumer MAY continue; if it cannot guarantee semantics, it MUST report `unsupported-version` or mark affected rules unavailable, and MUST NOT silently misinterpret.
- The core status enum stays stable within the same major version; status details for advanced capabilities are expressed through diagnostics.
- Consumers MUST: validate structure and references; match Page Rules per section 5; report resolution and validation results separately; preserve unknown semantic names; never execute arbitrary code; output stable statuses and diagnostic codes; produce deterministic results for the same input.
- When a consumer does not support a standard Locator type, Context type, or extension type/capability, it MUST explicitly report `unsupported` / `unavailable` and MUST NOT silently ignore required conditions.
- When Rule List structure is invalid, the consumer MUST reject the affected Rule List or rules and MUST NOT produce apparently successful partial results without marking them.

---

## 15. Deferred from 1.0

The following are explicitly out of scope for the slim 1.0 core and may be introduced later as extensions or subsequent versions:

1. Rule Set Composition (`imports`) and dependency version locking;
2. explicit Page Rule composition (`augment`);
3. semantic inheritance DAG and vocabulary definition documents;
4. Contextual Selection and `includeDerived`;
5. `ConsumerCapabilities` and the `requires` extension-requirement protocol;
6. YAML equivalent binding;
7. the full Distribution Profile (redirect limits, rollback flow, cache keys, polling/scheduling details, conditional request details, multi-source conflict details);
8. local overrides / object-level patch mechanism for customizing rules without editing the original Rule List;
9. catalog / bundle formats for distributing multiple RuleLists in one source;
10. digital signatures, publisher authentication, and trust systems;
11. a full diagnostic-code category registry and severity specification;
12. a full layered result structure (Context / Group / Locator result objects);
13. standalone Conformance documentation, JSON Schema, and conformance test vectors (release deliverables, not part of this slim draft).

---

## Appendix A. Complete Example

```json
{
  "format": "wcs/1.0-draft",
  "meta": {
    "id": "org.example.rules",
    "version": "1.0.0",
    "title": "Example Rule List",
    "description": "Rules for example news sites",
    "update_url": "https://rules.example.org/update.json",
    "download_url": "https://rules.example.org/latest.json"
  },
  "rules": [
    {
      "id": "org.example.news",
      "version": "1.0.0",
      "title": "Example News Site",
      "pages": [
        {
          "id": "article-page",
          "priority": 0,
          "match": {
            "url": {
              "include": [
                {
                  "protocol": "https",
                  "hostname": "news.example.org",
                  "pathname": "/story/*"
                }
              ],
              "exclude": [
                {
                  "pathname": "/story/*/settings/*"
                }
              ]
            }
          },
          "contexts": [
            {
              "id": "main-document",
              "type": "document",
              "parent": null
            },
            {
              "id": "comments-shadow",
              "type": "shadow",
              "parent": "main-document",
              "entry": {
                "locators": [
                  {
                    "id": "comments-host-css",
                    "type": "css",
                    "value": "comment-list"
                  },
                  {
                    "id": "comments-host-fallback",
                    "type": "css",
                    "value": ".comments"
                  }
                ],
                "cardinality": {
                  "min": 1
                }
              }
            }
          ],
          "scopes": [
            {
              "id": "article",
              "semantics": [
                "article"
              ],
              "parent": null,
              "required": true,
              "groups": [
                {
                  "id": "article-body",
                  "context": "main-document",
                  "required": true,
                  "locators": [
                    {
                      "id": "body-semantic",
                      "type": "css",
                      "value": "main article"
                    },
                    {
                      "id": "body-class",
                      "type": "css",
                      "value": "article.content"
                    }
                  ],
                  "exclude": [
                    {
                      "id": "exclude-ads",
                      "type": "css",
                      "value": "aside.ad"
                    }
                  ]
                }
              ]
            },
            {
              "id": "article-title",
              "semantics": [
                "document-title"
              ],
              "parent": "article",
              "required": true,
              "groups": [
                {
                  "id": "title",
                  "context": "main-document",
                  "required": true,
                  "locators": [
                    {
                      "id": "title-css",
                      "type": "css",
                      "value": "h1.post-title"
                    },
                    {
                      "id": "title-role",
                      "type": "role",
                      "value": "heading"
                    }
                  ],
                  "cardinality": {
                    "min": 1,
                    "max": 1
                  }
                }
              ]
            },
            {
              "id": "comment-body",
              "semantics": [
                "comments"
              ],
              "parent": null,
              "required": false,
              "groups": [
                {
                  "id": "comments-body",
                  "context": "comments-shadow",
                  "required": true,
                  "locators": [
                    {
                      "id": "comment-body-css",
                      "type": "css",
                      "value": ".comment-body"
                    }
                  ]
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

## Appendix B. Defaults Summary

| Item | Default |
|---|---|
| Page Rule `priority` / `enabled` | `0` / `true` |
| `match.url` without `search` / `hash` | URLPattern default `*` (query and fragment ignored) |
| Context `parent` (root) | `null` |
| Scope `parent` / `required` | `null` / `false` |
| Group `required` | `true` |
| Group effective cardinality | explicit `cardinality` > intersection of Scope semantic defaults > `{ min: 0, max: unbounded }` |
| Group strategy | fixed `fallback` |
| `text.mode` / `caseSensitive` | `"exact"` / `true` |
| `role.nameMatch` | `"exact"` |
| `attribute.operator` / `caseSensitive` | `"exists"` / `true` |
| ScopeSelection `overlap_policy` | `"per-scope"` |
| Unknown semantic names | preserve and match exactly |
| Diagnostic `severity` | `"error"` |
| Unknown fields in the same format version | invalid |
