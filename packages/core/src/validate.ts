import type { Cardinality, Context, Diagnostic, Locator, LocatorGroup, PageRule, RuleList, RuleListMeta, RuleSet, Scope } from './types.js'
import { isValidUrlPattern } from './urlPattern.js'

const RULE_SET_ID_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/
const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9a-z.-]+)?(?:\+[0-9a-z.-]+)?$/i
const KEBAB_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const EXT_SEMANTIC_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+:[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const EXT_TYPE_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+:[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const CORE_CONTEXT_TYPES = new Set(['document', 'shadow', 'frame'])
const CORE_LOCATOR_TYPES = new Set(['css', 'xpath', 'text', 'role', 'attribute'])
const CORE_SEMANTICS = new Set([
  'main-content',
  'article',
  'document-title',
  'heading',
  'paragraph',
  'list',
  'list-item',
  'quote',
  'code',
  'caption',
  'author',
  'date',
  'navigation',
  'sidebar',
  'advertisement',
  'comments',
  'media',
  'related-content',
  'boilerplate',
])

/** Default cardinality declared by the core semantic vocabulary. */
export const CORE_CARDINALITY: Record<string, { min?: number, max?: number }> = {
  'main-content': { min: 1 },
  'article': { min: 1 },
  'document-title': { max: 1 },
}

/** Create a diagnostic object with default severity `"error"`. */
export function diag(code: string, extra: Partial<Diagnostic> = {}): Diagnostic {
  return { code, severity: 'error', ...extra }
}

/** Return true when `value` is a valid core short semantic name or a namespaced extension semantic. */
export function isSemanticName(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false
  }
  return CORE_SEMANTICS.has(value) || KEBAB_RE.test(value) || EXT_SEMANTIC_RE.test(value)
}

/** Return true when `value` is a namespaced extension type (`namespace:name`). */
export function isExtensionType(value: string): boolean {
  return EXT_TYPE_RE.test(value)
}

/** Return true when `value` is a core Locator type or a namespaced extension type. */
export function isValidLocatorType(value: unknown): value is string {
  return typeof value === 'string' && (CORE_LOCATOR_TYPES.has(value) || EXT_TYPE_RE.test(value))
}

/** Return true when `value` is a core Context type or a namespaced extension type. */
export function isValidContextType(value: unknown): value is string {
  return typeof value === 'string' && (CORE_CONTEXT_TYPES.has(value) || EXT_TYPE_RE.test(value))
}

function dedupeDiagnostics(list: Diagnostic[]): Diagnostic[] {
  const seen = new Set<string>()
  const out: Diagnostic[] = []
  for (const item of list) {
    const key = `${item.code}|${item.object_id ?? ''}|${item.path ?? ''}`
    if (!seen.has(key)) {
      seen.add(key)
      out.push(item)
    }
  }
  return out
}

function hasCycle(ids: Set<string>, getParent: (id: string) => string | null | undefined): boolean {
  const state = new Map<string, 0 | 1 | 2>()
  const visit = (id: string): boolean => {
    if (!ids.has(id)) {
      return false
    }
    const current = state.get(id) ?? 0
    if (current === 1) {
      return true
    }
    if (current === 2) {
      return false
    }
    state.set(id, 1)
    const parent = getParent(id)
    if (parent != null && visit(parent)) {
      return true
    }
    state.set(id, 2)
    return false
  }
  for (const id of ids) {
    if (visit(id)) {
      return true
    }
  }
  return false
}

function validateUrlPattern(pattern: unknown): boolean {
  return isValidUrlPattern(pattern)
}

function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

function validateCardinality(value: Cardinality | undefined, object_id: string, diagnostics: Diagnostic[]): void {
  if (!value || typeof value !== 'object') {
    return
  }
  if (value.min !== undefined && !isNonNegativeInt(value.min)) {
    diagnostics.push(diag('invalid-cardinality', { object_id }))
    return
  }
  if (value.max !== undefined && !isNonNegativeInt(value.max)) {
    diagnostics.push(diag('invalid-cardinality', { object_id }))
    return
  }
  if (value.min !== undefined && value.max !== undefined && value.min > value.max) {
    diagnostics.push(diag('invalid-cardinality', { object_id }))
  }
}

const STRING_VALUE_LOCATOR_TYPES = new Set(['css', 'xpath', 'text', 'role'])

function validateLocatorValue(locator: Locator, diagnostics: Diagnostic[]): void {
  if (STRING_VALUE_LOCATOR_TYPES.has(locator.type)) {
    if (typeof locator.value !== 'string' || locator.value.length === 0) {
      diagnostics.push(diag('invalid-rule-list', { object_id: locator.id, message: `Locator ${locator.type} value must be a non-empty string` }))
    }
    return
  }
  if (locator.type === 'attribute') {
    const value = locator.value as { name?: unknown } | null
    if (!value || typeof value !== 'object' || typeof value.name !== 'string' || value.name.length === 0) {
      diagnostics.push(diag('invalid-rule-list', { object_id: locator.id, message: 'attribute locator value.name is required' }))
    }
  }
}

function validateLocator(locator: unknown, diagnostics: Diagnostic[]): void {
  if (!locator || typeof locator !== 'object') {
    diagnostics.push(diag('invalid-rule-list', { message: 'Locator must be an object' }))
    return
  }
  const value = locator as Locator
  if (!isValidLocatorType(value.type)) {
    diagnostics.push(diag('invalid-rule-list', { object_id: value.id, message: 'unknown locator type must be core or namespaced extension' }))
  }
  validateLocatorValue(value, diagnostics)
}

function validateLocatorList(locators: unknown, diagnostics: Diagnostic[]): void {
  if (!Array.isArray(locators)) {
    diagnostics.push(diag('invalid-rule-list', { message: 'locators must be an array' }))
    return
  }
  const ids = new Set<string>()
  for (const locator of locators) {
    const id = locator && typeof locator === 'object' ? (locator as Locator).id : undefined
    if (id) {
      if (ids.has(id)) {
        diagnostics.push(diag('duplicate-id', { object_id: id }))
      }
      ids.add(id)
    }
    validateLocator(locator, diagnostics)
  }
}

function validateGroup(group: LocatorGroup, contextIds: Set<string>, diagnostics: Diagnostic[]): void {
  if (!contextIds.has(group.context)) {
    diagnostics.push(diag('unresolved-reference', { object_id: group.id, message: `missing context ${group.context}` }))
  }
  validateCardinality(group.cardinality, group.id, diagnostics)
  const hasLocators = Array.isArray(group.locators) && group.locators.length > 0
  if (!hasLocators) {
    diagnostics.push(diag('invalid-rule-list', { object_id: group.id, message: 'group.locators must be non-empty' }))
  }
  if (group.exclude !== undefined && !Array.isArray(group.exclude)) {
    diagnostics.push(diag('invalid-rule-list', { object_id: group.id, message: 'group.exclude must be an array' }))
  }
  if (hasLocators) {
    validateLocatorList([
      ...group.locators,
      ...(Array.isArray(group.exclude) ? group.exclude : []),
    ], diagnostics)
  }
  else if (Array.isArray(group.exclude)) {
    validateLocatorList(group.exclude, diagnostics)
  }
}

function validateSemantics(scope: Scope, diagnostics: Diagnostic[]): void {
  if (!Array.isArray(scope.semantics) || scope.semantics.length === 0) {
    diagnostics.push(diag('invalid-semantic', { object_id: scope.id, message: 'semantics must be a non-empty array' }))
    return
  }
  for (const semantic of scope.semantics) {
    if (!isSemanticName(semantic)) {
      diagnostics.push(diag('invalid-semantic', { object_id: scope.id, path: `/semantics/${semantic}` }))
    }
  }
}

function validateScope(scope: Scope, contextIds: Set<string>, diagnostics: Diagnostic[]): void {
  validateSemantics(scope, diagnostics)
  if (!Array.isArray(scope.groups) || scope.groups.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { object_id: scope.id, message: 'scope.groups must be non-empty' }))
    return
  }
  const groupIds = new Set<string>()
  for (const group of scope.groups) {
    if (!group || typeof group !== 'object') {
      diagnostics.push(diag('invalid-rule-list', { object_id: scope.id, message: 'LocatorGroup must be an object' }))
      continue
    }
    if (groupIds.has(group.id)) {
      diagnostics.push(diag('duplicate-id', { object_id: group.id }))
    }
    groupIds.add(group.id)
    validateGroup(group, contextIds, diagnostics)
  }
}

function validateContext(context: Context, contextById: Map<string, Context>, diagnostics: Diagnostic[]): void {
  if (context.parent == null) {
    if (context.entry) {
      diagnostics.push(diag('invalid-rule-list', { object_id: context.id, message: 'root context must not have entry' }))
    }
    return
  }
  if (!contextById.has(context.parent)) {
    diagnostics.push(diag('unresolved-reference', { object_id: context.id, message: `missing parent context ${context.parent}` }))
  }
  if (context.type === 'document') {
    diagnostics.push(diag('invalid-rule-list', { object_id: context.id, message: 'non-root context cannot be document' }))
  }
  if (!context.entry || typeof context.entry !== 'object') {
    diagnostics.push(diag('invalid-rule-list', { object_id: context.id, message: 'non-root context requires entry' }))
    return
  }
  validateCardinality(context.entry.cardinality, context.id, diagnostics)
  if (!Array.isArray(context.entry.locators) || context.entry.locators.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { object_id: context.id, message: 'context.entry.locators must be non-empty' }))
  }
  if (context.entry.exclude !== undefined && !Array.isArray(context.entry.exclude)) {
    diagnostics.push(diag('invalid-rule-list', { object_id: context.id, message: 'context.entry.exclude must be an array' }))
  }
  validateLocatorList([
    ...(Array.isArray(context.entry.locators) ? context.entry.locators : []),
    ...(Array.isArray(context.entry.exclude) ? context.entry.exclude : []),
  ], diagnostics)
}

function validateContexts(pageRule: PageRule, diagnostics: Diagnostic[]): Set<string> {
  const rawContexts = Array.isArray(pageRule.contexts) ? pageRule.contexts : []
  const contexts: Context[] = []
  const contextIds = new Set<string>()
  for (const context of rawContexts) {
    if (!context || typeof context !== 'object') {
      diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, message: 'Context must be an object' }))
      continue
    }
    contexts.push(context)
    if (contextIds.has(context.id)) {
      diagnostics.push(diag('duplicate-id', { object_id: context.id }))
    }
    contextIds.add(context.id)
    if (!isValidContextType(context.type)) {
      diagnostics.push(diag('unsupported-context', { object_id: context.id }))
    }
  }
  const contextById = new Map(contexts.map(context => [context.id, context]))
  const roots = contexts.filter(context => context.parent == null)
  const documentRoots = roots.filter(context => context.type === 'document')
  if (contexts.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, path: '/contexts', message: 'Page Rule contexts must be non-empty' }))
  }
  else if (roots.length !== 1 || documentRoots.length !== 1) {
    diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, message: 'Page Rule must have exactly one document root context' }))
  }
  for (const context of contexts) {
    validateContext(context, contextById, diagnostics)
  }
  if (hasCycle(new Set(contextById.keys()), id => contextById.get(id)?.parent ?? null)) {
    diagnostics.push(diag('cycle-detected', { message: 'Context Tree contains a cycle' }))
  }
  return contextIds
}

function validateScopes(pageRule: PageRule, contextIds: Set<string>, scope_ids: Set<string>, diagnostics: Diagnostic[]): void {
  const rawScopes = Array.isArray(pageRule.scopes) ? pageRule.scopes : []
  if (rawScopes.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, path: '/scopes', message: 'Page Rule scopes must be non-empty' }))
  }
  const scopes: Scope[] = []
  for (const scope of rawScopes) {
    if (!scope || typeof scope !== 'object') {
      diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, message: 'Scope must be an object' }))
      continue
    }
    scopes.push(scope)
  }
  const scopeById = new Map(scopes.map(scope => [scope.id, scope]))
  for (const scope of scopes) {
    if (scope_ids.has(scope.id)) {
      diagnostics.push(diag('duplicate-id', { object_id: scope.id }))
    }
    scope_ids.add(scope.id)
    if (scope.parent != null && !scopeById.has(scope.parent)) {
      diagnostics.push(diag('unresolved-reference', { object_id: scope.id, message: `missing parent scope ${scope.parent}` }))
    }
    validateScope(scope, contextIds, diagnostics)
  }
  if (hasCycle(new Set(scopeById.keys()), id => scopeById.get(id)?.parent ?? null)) {
    diagnostics.push(diag('cycle-detected', { message: 'Scope Tree contains a cycle' }))
  }
}

function validatePatterns(pageRule: PageRule, diagnostics: Diagnostic[]): void {
  const include = pageRule.match?.url?.include
  const exclude = pageRule.match?.url?.exclude
  if (!Array.isArray(include) || include.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, path: '/match/url/include', message: 'match.url.include must be non-empty' }))
  }
  if (exclude !== undefined && !Array.isArray(exclude)) {
    diagnostics.push(diag('invalid-rule-list', { object_id: pageRule.id, path: '/match/url/exclude', message: 'match.url.exclude must be an array' }))
  }
  const patterns = [
    ...(Array.isArray(include) ? include : []),
    ...(Array.isArray(exclude) ? exclude : []),
  ]
  for (const pattern of patterns) {
    if (!validateUrlPattern(pattern)) {
      diagnostics.push(diag('invalid-url-pattern', { object_id: pageRule.id }))
    }
  }
}

function validatePageRule(pageRule: PageRule, scope_ids: Set<string>, diagnostics: Diagnostic[]): void {
  const contextIds = validateContexts(pageRule, diagnostics)
  validateScopes(pageRule, contextIds, scope_ids, diagnostics)
  validatePatterns(pageRule, diagnostics)
}

function validateMeta(meta: RuleListMeta | undefined, diagnostics: Diagnostic[]): void {
  if (!meta || typeof meta !== 'object') {
    diagnostics.push(diag('invalid-rule-list', { path: '/meta', message: 'meta is required' }))
    return
  }
  if (typeof meta.id !== 'string' || !RULE_SET_ID_RE.test(meta.id)) {
    diagnostics.push(diag('invalid-rule-list', { path: '/meta/id' }))
  }
  if (typeof meta.version !== 'string' || !SEMVER_RE.test(meta.version)) {
    diagnostics.push(diag('invalid-rule-list', { path: '/meta/version' }))
  }
  for (const key of ['title', 'description'] as const) {
    if (meta[key] !== undefined && typeof meta[key] !== 'string') {
      diagnostics.push(diag('invalid-rule-list', { path: `/meta/${key}` }))
    }
  }
  for (const key of ['update_url', 'download_url'] as const) {
    const value = meta[key]
    if (value !== undefined && (typeof value !== 'string' || !value.startsWith('https://'))) {
      diagnostics.push(diag('invalid-rule-list', { path: `/meta/${key}` }))
    }
  }
}

function validateRuleSet(ruleSet: RuleSet, ruleSetIds: Set<string>, diagnostics: Diagnostic[]): void {
  if (typeof ruleSet.id !== 'string' || !RULE_SET_ID_RE.test(ruleSet.id)) {
    diagnostics.push(diag('invalid-rule-list', { object_id: ruleSet.id, message: 'rule set id is invalid' }))
  }
  else {
    if (ruleSetIds.has(ruleSet.id)) {
      diagnostics.push(diag('duplicate-id', { object_id: ruleSet.id }))
    }
    ruleSetIds.add(ruleSet.id)
  }
  if (typeof ruleSet.version !== 'string' || !SEMVER_RE.test(ruleSet.version)) {
    diagnostics.push(diag('invalid-rule-list', { object_id: ruleSet.id, message: 'rule set version must be SemVer' }))
  }
  if (!Array.isArray(ruleSet.pages) || ruleSet.pages.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { object_id: ruleSet.id, message: 'rule set pages must be non-empty' }))
    return
  }
  const pageRuleIds = new Set<string>()
  const scopeIds = new Set<string>()
  for (const pageRule of ruleSet.pages) {
    if (!pageRule || typeof pageRule !== 'object') {
      diagnostics.push(diag('invalid-rule-list', { object_id: ruleSet.id, message: 'Page Rule must be an object' }))
      continue
    }
    if (pageRuleIds.has(pageRule.id)) {
      diagnostics.push(diag('duplicate-id', { object_id: pageRule.id }))
    }
    pageRuleIds.add(pageRule.id)
    validatePageRule(pageRule, scopeIds, diagnostics)
  }
}

/**
 * Validate a Rule List's structure, metadata, Rule Sets, IDs, references,
 * trees, semantics, cardinality, and URL patterns.
 *
 * Field-level checks such as types and enums are handled by the JSON Schema.
 * Returns `{ valid, diagnostics }`; never throws for invalid input.
 */
export function validateRuleList(doc: RuleList): { valid: boolean, diagnostics: Diagnostic[] } {
  const diagnostics: Diagnostic[] = []
  if (!doc || typeof doc !== 'object') {
    return { valid: false, diagnostics: [diag('invalid-rule-list', { message: 'rule list must be an object' })] }
  }
  if (typeof doc.format !== 'string') {
    diagnostics.push(diag('invalid-rule-list', { path: '/format', message: 'format is required' }))
  }
  else if (!/^wcs\/1\./.test(doc.format)) {
    diagnostics.push(diag('unsupported-version', { path: '/format' }))
  }
  validateMeta(doc.meta, diagnostics)
  if (!Array.isArray(doc.rules) || doc.rules.length === 0) {
    diagnostics.push(diag('invalid-rule-list', { path: '/rules', message: 'rules must be non-empty' }))
    return { valid: false, diagnostics: dedupeDiagnostics(diagnostics) }
  }
  const ruleSetIds = new Set<string>()
  for (const ruleSet of doc.rules) {
    if (ruleSet && typeof ruleSet === 'object') {
      validateRuleSet(ruleSet, ruleSetIds, diagnostics)
    }
    else {
      diagnostics.push(diag('invalid-rule-list', { message: 'Rule Set must be an object' }))
    }
  }
  const deduped = dedupeDiagnostics(diagnostics)
  return { valid: !deduped.some(item => item.severity === 'error'), diagnostics: deduped }
}
