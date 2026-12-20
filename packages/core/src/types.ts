/**
 * A WCS Rule List: a versioned list of Rule Sets plus list metadata.
 * See `spec/WCS-1.0.md` section 3.1.
 */
export interface RuleList {
  /** Format identifier, e.g. `"wcs/1.0-draft"`. */
  format: string
  /** Rule List metadata: identity, version, description, and optional update URLs. */
  meta: RuleListMeta
  /** Rule Sets in this list; must be non-empty and have unique IDs. */
  rules: RuleSet[]
}

/**
 * List-level metadata for a WCS Rule List.
 * See `spec/WCS-1.0.md` section 3.1.
 */
export interface RuleListMeta {
  /** Globally stable reverse-domain identifier, e.g. `"org.example.rules"`. */
  id: string
  /** SemVer 2.0.0 version of this Rule List. */
  version: string
  title?: string
  description?: string
  /** Optional HTTPS URL returning `wcs-update/1.0` update metadata. */
  update_url?: string
  /** Optional HTTPS URL returning the latest full Rule List. */
  download_url?: string
}

/**
 * Update metadata returned by `meta.update_url` (`wcs-update/1.0`).
 * See `spec/WCS-1.0.md` section 10.3.
 */
export interface UpdateMetadata {
  /** Must be `"wcs-update/1.0"`. */
  format: string
  /** Rule List identifier; must match the installed `meta.id`. */
  id: string
  /** SemVer 2.0.0 version of the available Rule List. */
  version: string
  /** HTTPS URL returning the full Rule List. */
  download_url: string
  /** 64 lowercase hex characters: SHA-256 of the raw Rule List bytes. */
  sha256: string
  /** Optional RFC 3339 publication date-time. */
  updated?: string
  /** Optional human-readable release notes. */
  notes?: string
}

/**
 * A collection of Page Rules for one website or site family.
 * See `spec/WCS-1.0.md` section 3.2.
 */
export interface RuleSet {
  /** Globally stable reverse-domain identifier, unique within the Rule List. */
  id: string
  /** SemVer 2.0.0 version of the Rule Set. */
  version: string
  title?: string
  description?: string
  /** Page Rules in this Rule Set; must be non-empty. */
  pages: PageRule[]
}

/**
 * Describes one page type and owns its Context tree and Scope tree.
 * See `spec/WCS-1.0.md` section 3.3.
 */
export interface PageRule {
  /** Unique within the Rule Set. */
  id: string
  /** Higher priority wins when multiple Page Rules match; default `0`. */
  priority?: number
  /** Disabled rules do not participate in matching; default `true`. */
  enabled?: boolean
  /** URL matching conditions. */
  match: UrlMatch
  /** Contexts belonging to this Page Rule; exactly one `document` root. */
  contexts: Context[]
  /** Scopes belonging to this Page Rule; must be non-empty. */
  scopes: Scope[]
}

/** URL include/exclude conditions for a Page Rule. */
export interface UrlMatch {
  url: {
    /** Non-empty list of URL patterns; matching any one passes. */
    include: UrlPattern[]
    /** Optional list of URL patterns; matching any one rejects. */
    exclude?: UrlPattern[]
  }
}

/**
 * A WHATWG URL Pattern component object.
 * Omitted components default to `*`, which ignores query strings and fragments.
 */
export interface UrlPattern {
  protocol?: string
  username?: string
  password?: string
  hostname?: string
  port?: string
  pathname?: string
  search?: string
  hash?: string
  base_url?: string
}

/**
 * A browsing context in which Locators are evaluated.
 * See `spec/WCS-1.0.md` section 6.
 */
export interface Context {
  /** Unique within the Page Rule. */
  id: string
  /** Core: `"document"`, `"shadow"`, `"frame"`; or a namespaced extension type. */
  type: string
  /** Parent Context ID, or `null` for the single `document` root. */
  parent: string | null
  /** Entry locator group; required for non-root Contexts, forbidden for the root. */
  entry?: ContextEntry
}

/** Locators that find the boundary (shadow host or iframe) of a child Context in its parent. */
export interface ContextEntry {
  locators: Locator[]
  cardinality?: Cardinality
  exclude?: Locator[]
}

/**
 * A logical content region on a page.
 * See `spec/WCS-1.0.md` section 3.5.
 */
export interface Scope {
  /** Unique within the Rule Set. */
  id: string
  /** Semantic labels such as `"article"`, `"document-title"`, or `"org.example:diff"`. */
  semantics: string[]
  /** Parent Scope ID within this Page Rule for logical nesting, or `null`. */
  parent?: string | null
  /** Whether this Scope is required for Page Rule success; default `false`. */
  required?: boolean
  /** Locator groups forming the parts of this Scope; must be non-empty. */
  groups: LocatorGroup[]
}

/**
 * One part of a Scope, located in a single Context with ordered Locator fallback.
 * See `spec/WCS-1.0.md` section 3.6.
 */
export interface LocatorGroup {
  /** Unique within its Scope. */
  id: string
  /** Context ID within the same Page Rule. */
  context: string
  /** Whether this Group is required for Scope success; default `true`. */
  required?: boolean
  /** Ordered fallback Locators; must be non-empty. */
  locators: Locator[]
  /** Explicit match-count constraints; overrides semantic defaults. */
  cardinality?: Cardinality
  /** Locators whose matched nodes and subtrees are removed before validation. */
  exclude?: Locator[]
}

/** Allowed match count range for a Locator Group. */
export interface Cardinality {
  min?: number
  max?: number
}

/**
 * A single portable locating strategy.
 * See `spec/WCS-1.0.md` section 3.7 and section 7.
 */
export interface Locator {
  /** Recommended unique ID within its Group, used in result provenance. */
  id?: string
  /** Core type (`css`, `xpath`, `text`, `role`, `attribute`) or namespaced extension type. */
  type: string
  /** Type-specific input value. */
  value: unknown
  /** Type-specific options. */
  options?: Record<string, unknown>
}

export type DiagnosticSeverity = 'error' | 'warning' | 'info'

/** A machine-readable diagnostic emitted during validation or evaluation. */
export interface Diagnostic {
  /** Stable machine-readable code, e.g. `"cardinality-exceeded"`. */
  code: string
  severity?: DiagnosticSeverity
  /** Human-readable message; not for machine branching. */
  message?: string
  /** Related object ID, when applicable. */
  object_id?: string
  /** Rule List path, when applicable. */
  path?: string
}

export type ScopeStatus = 'matched' | 'partial' | 'not-found' | 'invalid' | 'pending' | 'unsupported' | 'unavailable' | 'not-evaluated'

export type PageRuleStatus = 'not-applicable' | 'matched' | 'partial' | 'invalid' | 'pending' | 'unsupported' | 'unavailable'

/** Result for one Scope. */
export interface ScopeResult {
  scope_id: string
  status: ScopeStatus
  /** Number of matched elements after deduplication; `0` for failed/pending/not-evaluated scopes. */
  matched_node_count: number
  /** IDs (or indices) of the winning Locators, when matched. */
  winning_locator_ids?: string[]
  diagnostics?: Diagnostic[]
}

/** Result for one effective Page Rule. */
export interface PageRuleResult {
  /** Rule Set that owns the effective Page Rule. */
  rule_set_id: string
  page_rule_id: string
  status: PageRuleStatus
  /** Always `true` for entries in `EvaluationResult.page_rule_results`. */
  selected: boolean
  scopes: ScopeResult[]
  diagnostics?: Diagnostic[]
}

/**
 * Result of evaluating a page with a Rule List.
 * Contains runtime DOM references in `elements_by_scope`; use
 * `serializeEvaluationResult()` for a JSON-serializable result.
 */
export interface EvaluationResult {
  rule_list_valid: boolean
  rule_list_id: string
  rule_list_version: string
  /** Rule Set of the effective Page Rule, when one is selected. */
  rule_set_id?: string
  rule_set_version?: string
  /** Optional provenance set by the consumer when known. */
  source?: 'builtin' | 'subscription' | 'local'
  page_rule_results: PageRuleResult[]
  /** Top-level summary of all evaluated Scopes. */
  scope_results: ScopeResult[]
  /** Scope IDs that still have nodes after selection and overlap handling, in selection order. */
  processing_scopes: string[]
  /** Runtime-only map from Scope ID to matched DOM elements. */
  elements_by_scope: Map<string, Element[]>
  diagnostics: Diagnostic[]
}

/** JSON-serializable result shape (runtime `elements_by_scope` removed). */
export type SerializedEvaluationResult = Omit<EvaluationResult, 'elements_by_scope'>

export type OverlapPolicy = 'per-scope' | 'outermost' | 'innermost' | 'priority'

/** Consumer-side selection of Scopes and overlap handling. */
export interface ScopeSelection {
  /** Select Scopes by exact semantic name. */
  semantic?: string[]
  /** Select Scopes by exact Scope ID (`RuleSetID#ScopeID` or local ID). */
  scope_ids?: string[]
  /** Scopes to exclude; takes precedence over include. */
  exclude?: {
    semantic?: string[]
    scope_ids?: string[]
  }
  /** How to handle overlapping nodes; default `"per-scope"`. */
  overlap_policy?: OverlapPolicy
}

export type ContextResolutionStatus = 'resolved' | 'pending' | 'unavailable' | 'unsupported'

export interface ShadowContextResolution {
  status: ContextResolutionStatus
  root?: ShadowRoot
}

export interface FrameContextResolution {
  status: ContextResolutionStatus
  document?: Document
}

/**
 * Optional environment hooks for resolving Context boundaries.
 * Defaults use live DOM APIs (`host.shadowRoot` / `iframe.contentDocument`).
 */
export interface ContextAdapter {
  resolveShadow?: (host: Element) => ShadowContextResolution
  resolveFrame?: (host: Element) => FrameContextResolution
}

/** Options for `evaluatePage()`. */
export interface EvaluateOptions {
  /** Page URL used for Page Rule matching. */
  url: string
  /** Page DOM document to evaluate. */
  document: Document
  /** Consumer selection; when omitted, all Scopes are evaluated. */
  selection?: ScopeSelection
  /** Optional environment hooks for shadow/frame boundary resolution. */
  contextAdapter?: ContextAdapter
}
