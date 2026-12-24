/** Shared literal constants used by validation and evaluation. */

export const RULE_STATUS = {
  matched: 'matched',
  notFound: 'not-found',
  invalid: 'invalid',
  pending: 'pending',
  unsupported: 'unsupported',
  unavailable: 'unavailable',
} as const

export type RuleStatus = typeof RULE_STATUS[keyof typeof RULE_STATUS]

export const LOCATOR_TYPE = {
  css: 'css',
  xpath: 'xpath',
} as const

export type LocatorType = typeof LOCATOR_TYPE[keyof typeof LOCATOR_TYPE]

export const RULE_TYPE = {
  match: 'match',
  exclude: 'exclude',
} as const

export type RuleType = typeof RULE_TYPE[keyof typeof RULE_TYPE]

export const CONTEXT_TYPE = {
  shadow: 'shadow',
  frame: 'frame',
} as const

export type ContextType = typeof CONTEXT_TYPE[keyof typeof CONTEXT_TYPE]

export const DOM_ROOT_KIND = {
  document: 'document',
  shadow: CONTEXT_TYPE.shadow,
  frame: CONTEXT_TYPE.frame,
} as const

export type DomRootKind = typeof DOM_ROOT_KIND[keyof typeof DOM_ROOT_KIND]

export const CONTEXT_RESOLUTION_STATUS = {
  resolved: 'resolved',
  pending: 'pending',
  unavailable: 'unavailable',
  unsupported: 'unsupported',
} as const

export type ContextResolutionStatus = typeof CONTEXT_RESOLUTION_STATUS[keyof typeof CONTEXT_RESOLUTION_STATUS]

export const DIAGNOSTIC_SEVERITY = {
  error: 'error',
  warning: 'warning',
  info: 'info',
} as const

export type DiagnosticSeverity = typeof DIAGNOSTIC_SEVERITY[keyof typeof DIAGNOSTIC_SEVERITY]

export const DIAGNOSTIC_CODE = {
  invalidRuleList: 'invalid-rule-list',
  unsupportedVersion: 'unsupported-version',
  duplicateId: 'duplicate-id',
  duplicateRuleName: 'duplicate-rule-name',
  unresolvedReference: 'unresolved-reference',
  invalidUrlPattern: 'invalid-url-pattern',
  invalidSemantic: 'invalid-semantic',
  invalidLocator: 'invalid-locator',
  invalidContext: 'invalid-context',
  matchConflict: 'match-conflict',
  matchSuperseded: 'match-superseded',
  contextNotFound: 'context-not-found',
  contextUnavailable: 'context-unavailable',
  resourceLimitExceeded: 'resource-limit-exceeded',
  invalidUpdateMetadata: 'invalid-update-metadata',
  integrityMismatch: 'integrity-mismatch',
  subscriptionConflict: 'subscription-conflict',
} as const

export type DiagnosticCode = typeof DIAGNOSTIC_CODE[keyof typeof DIAGNOSTIC_CODE]

export const URL_PATTERN_COMPONENT = {
  protocol: 'protocol',
  hostname: 'hostname',
  port: 'port',
  pathname: 'pathname',
  search: 'search',
  hash: 'hash',
} as const

export const URL_PATTERN_COMPONENTS = [
  URL_PATTERN_COMPONENT.protocol,
  URL_PATTERN_COMPONENT.hostname,
  URL_PATTERN_COMPONENT.port,
  URL_PATTERN_COMPONENT.pathname,
  URL_PATTERN_COMPONENT.search,
  URL_PATTERN_COMPONENT.hash,
] as const

export type UrlPatternComponent = typeof URL_PATTERN_COMPONENTS[number]

export const UPDATE_FORMAT = 'wcs-update/1.0'

export type UpdateFormat = typeof UPDATE_FORMAT
