import type {
  ContextResolutionStatus,
  ContextType,
  DiagnosticCode,
  DiagnosticSeverity,
  LocatorType,
  RuleStatus,
  UpdateFormat,
} from './constants.js'

/**
 * A WCS RuleList: document metadata, URL match definitions, and content rules.
 */
export interface RuleList {
  /** Format identifier, e.g. `"wcs/1.0-draft"`. */
  format: string
  /** RuleList metadata: identity, version, description, and optional update URLs. */
  meta: RuleListMeta
  /** Reusable URL match definitions; must be non-empty and have unique IDs. */
  matches: Match[]
  /** Content rules; each rule references a match by ID. */
  rules: Rule[]
}

/** Metadata shared by RuleList and wcs-update/1.0 update metadata. */
export interface RuleListMeta {
  /** Globally stable identifier, e.g. `"org.example.rules"`. */
  id: string
  /** SemVer 2.0.0 version of this RuleList. */
  version: string
  title?: string
  description?: string
  /** Optional HTTP(S) URL returning `wcs-update/1.0` update metadata. */
  update_url?: string
  /** Optional HTTP(S) URL returning the latest full RuleList. */
  download_url?: string
}

/** URL match definition referenced by content rules. */
export interface Match {
  /** Unique match identifier within the RuleList. */
  id: string
  /** Non-empty URL pattern list; matching any one includes the URL. */
  include: UrlPattern[]
  /** Optional URL pattern list; matching any one rejects the URL. */
  exclude?: UrlPattern[]
}

/** Supported URL Pattern components (six fields). */
export interface UrlPattern {
  protocol?: string
  hostname?: string
  port?: string
  pathname?: string
  search?: string
  hash?: string
}

/** Fields shared by match and page-level exclude rules. */
export interface RuleBase {
  /** Stable rule identifier; unique within its match. */
  name: string
  /** Referenced match.id. */
  match: string
  /** Defaults to true; false skips the rule during evaluation. */
  enabled?: boolean
  /** Ordered fallback locators; first non-empty result wins. */
  locators: Locator[]
  /** Optional Shadow DOM / iframe context chain, outer to inner. */
  context?: ContextStep[]
}

/** A content region rule. `type` omitted or `"match"` preserves content-region semantics. */
export interface MatchRule extends RuleBase {
  type?: 'match'
  /** Non-empty semantic labels describing the content region. */
  semantics: string[]
  /** Optional locators for elements to skip inside matched rule elements. */
  exclude?: Locator[]
}

/** A page-level exclusion rule. Matched elements are removed by consumers from the final selection. */
export interface ExcludeRule extends RuleBase {
  type: 'exclude'
  semantics?: never
  exclude?: never
}

/** A rule in a RuleList: content-region match or page-level exclude. */
export type Rule = MatchRule | ExcludeRule

/** A single portable locating strategy. */
export interface Locator {
  /** Optional readable identifier used in results/diagnostics. */
  name?: string
  /** Supported core types: `"css"` or `"xpath"`. */
  type: LocatorType
  /** CSS selector or XPath 1.0 expression. */
  value: string
  /** Reserved; no core options are defined for css/xpath. */
  options?: Record<string, unknown>
}

/** One step in a context chain: locate a host in the parent context and enter it. */
export interface ContextStep {
  /** `"shadow"` enters a Shadow Root; `"frame"` enters an iframe document. */
  type: ContextType
  /** Ordered locator fallback used to find the host element(s) in the parent context. */
  find: Locator[]
}

/** Update metadata returned by `meta.update_url` (`wcs-update/1.0`). */
export interface UpdateMetadata {
  format: UpdateFormat
  meta: RuleListMeta
  /** 64 lowercase hex characters: SHA-256 of the raw RuleList bytes. */
  sha256: string
}

/** A machine-readable diagnostic emitted during validation or evaluation. */
export interface Diagnostic {
  /** Stable machine-readable code, e.g. `"match-conflict"`. */
  code: DiagnosticCode | (string & {})
  severity?: DiagnosticSeverity
  /** Human-readable message; not for machine branching. */
  message?: string
  /** Dot/bracket path to the source field, e.g. `rules[1].locators[0]`. */
  path?: string
}

/** Result for one rule. */
export interface RuleResult {
  name: string
  /** Present as `"exclude"` for page-level exclude rules; MUST be omitted for match rules. */
  type?: 'exclude'
  status: RuleStatus
  /** Number of matched elements after deduplication. */
  matched_count: number
  /** Readable identifier of the winning locator (name or value). */
  matched_locator?: string
  diagnostics: Diagnostic[]
}

/**
 * Result of evaluating a RuleList against a page.
 * Runtime DOM references live in `elements_by_rule`; use
 * `serializeEvaluationResult()` for a JSON-serializable result.
 */
export interface EvaluationResult {
  valid: boolean
  id: string
  version: string
  /** Effective match id, omitted when no match applies or on conflict. */
  match_id?: string
  results: RuleResult[]
  /** Runtime-only map from rule name to matched DOM elements. */
  elements_by_rule: Map<string, Element[]>
  /** Runtime-only map from rule name to excluded DOM elements inside matched elements. */
  excluded_by_rule: Map<string, Element[]>
  diagnostics: Diagnostic[]
}

/** JSON-serializable result shape (runtime DOM maps removed). */
export type SerializedEvaluationResult = Omit<EvaluationResult, 'elements_by_rule' | 'excluded_by_rule'>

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
  /** Page URL used for URL match selection. */
  url: string
  /** Page DOM document to evaluate. */
  document: Document
  /** Optional environment hooks for shadow/frame boundary resolution. */
  contextAdapter?: ContextAdapter
}
