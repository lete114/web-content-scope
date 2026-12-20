import type { Diagnostic, EvaluationResult, PageRule, PageRuleResult, RuleList, RuleSet, ScopeResult, SerializedEvaluationResult } from './types.js'
import type { EvaluateOptions } from './types.js'
import type { ContextResult } from './contexts.js'
import type { DomRoot } from './locators.js'
import type { ScopeOutcome } from './status.js'
import { resolveContexts } from './contexts.js'
import { createLocatorCache, resolveGroup } from './locators.js'
import { computeProcessingScopes, selectScopes } from './selection.js'
import { aggregatePageRule, aggregateScope } from './status.js'
import { compareScore, ruleMatchesUrl, ruleSpecificity } from './urlMatch.js'
import { diag, validateRuleList } from './validate.js'

interface MatchedPageRule {
  rule: PageRule
  ruleSet: RuleSet
  specificity: number[][]
}

function emptyResult(ruleList: RuleList, diagnostics: Diagnostic[], valid: boolean): EvaluationResult {
  return {
    rule_list_valid: valid,
    rule_list_id: ruleList?.meta?.id ?? '',
    rule_list_version: ruleList?.meta?.version ?? '',
    page_rule_results: [],
    scope_results: [],
    processing_scopes: [],
    elements_by_scope: new Map(),
    diagnostics,
  }
}

function selectEffectivePageRule(ruleSets: RuleSet[], url: string): { match?: MatchedPageRule, diagnostics: Diagnostic[] } {
  const candidates: MatchedPageRule[] = ruleSets
    .flatMap(ruleSet => ruleSet.pages
      .filter(pageRule => pageRule.enabled !== false && ruleMatchesUrl(pageRule, url))
      .map(pageRule => ({ rule: pageRule, ruleSet, specificity: ruleSpecificity(pageRule, url) })))

  if (candidates.length === 0) {
    return { diagnostics: [] }
  }

  candidates.sort((a, b) => {
    const priorityDiff = (b.rule.priority ?? 0) - (a.rule.priority ?? 0)
    return priorityDiff !== 0 ? priorityDiff : compareScore(b.specificity, a.specificity)
  })

  const [winner, runnerUp] = candidates
  if (runnerUp
    && (winner!.rule.priority ?? 0) === (runnerUp.rule.priority ?? 0)
    && compareScore(winner!.specificity, runnerUp.specificity) === 0) {
    return { diagnostics: [diag('rule-conflict')] }
  }

  const superseded = candidates.slice(1).map(loser => diag('rule-superseded', { object_id: loser.rule.id, severity: 'info' }))
  return { match: winner!, diagnostics: superseded }
}

function missingContext(): ContextResult {
  return { status: 'not-found', roots: [], diagnostics: [] }
}

/**
 * Remove runtime-only DOM references (`elements_by_scope`) from an evaluation
 * result so it can be serialized as JSON or checked against the result schema.
 */
export function serializeEvaluationResult(result: EvaluationResult): SerializedEvaluationResult {
  return {
    rule_list_valid: result.rule_list_valid,
    rule_list_id: result.rule_list_id,
    rule_list_version: result.rule_list_version,
    ...(result.rule_set_id !== undefined ? { rule_set_id: result.rule_set_id } : {}),
    ...(result.rule_set_version !== undefined ? { rule_set_version: result.rule_set_version } : {}),
    ...(result.source !== undefined ? { source: result.source } : {}),
    page_rule_results: result.page_rule_results,
    scope_results: result.scope_results,
    processing_scopes: result.processing_scopes,
    diagnostics: result.diagnostics,
  }
}

/**
 * Evaluate a page with a WCS Rule List.
 *
 * Steps: validate the Rule List, match Page Rules across all Rule Sets by URL
 * and priority/specificity, resolve Contexts and Scopes, apply `selection`,
 * and aggregate statuses. Returns `rule_list_valid: false` with diagnostics
 * when the Rule List is invalid.
 */
export function evaluatePage(doc: RuleList, options: EvaluateOptions): EvaluationResult {
  const validation = validateRuleList(doc)
  if (!validation.valid) {
    return emptyResult(doc, validation.diagnostics, false)
  }

  const diagnostics: Diagnostic[] = [...validation.diagnostics]
  const selectionResult = selectEffectivePageRule(doc.rules, options.url)
  diagnostics.push(...selectionResult.diagnostics)
  const matched = selectionResult.match
  if (!matched) {
    return emptyResult(doc, diagnostics, true)
  }

  const { rule: pageRule, ruleSet } = matched
  const mainRoot: DomRoot = { kind: 'document', document: options.document, rootNode: options.document }
  const cache = createLocatorCache()
  const contextResults = resolveContexts(pageRule, mainRoot, options.contextAdapter, cache)
  for (const result of contextResults.values()) {
    diagnostics.push(...result.diagnostics)
  }

  const selection = selectScopes(pageRule, options.selection, ruleSet.id)
  diagnostics.push(...selection.diagnostics)

  const scopeResults: ScopeResult[] = []
  const outcomes = new Map<string, ScopeOutcome>()
  const elementsByScope = new Map<string, Element[]>()

  for (const scope of pageRule.scopes) {
    if (!selection.selected.has(scope.id)) {
      scopeResults.push({ scope_id: scope.id, status: 'not-evaluated', matched_node_count: 0 })
      outcomes.set(scope.id, { status: 'not-evaluated', matchedNodes: [], winning_locator_ids: [], diagnostics: [] })
      elementsByScope.set(scope.id, [])
      continue
    }

    const groupResults = scope.groups.map((group) => {
      const contextResult = contextResults.get(group.context) ?? missingContext()
      const result = resolveGroup(group, contextResult, scope, cache)
      diagnostics.push(...result.diagnostics)
      return result
    })
    const aggregated = aggregateScope(groupResults)
    const scopeResult: ScopeResult = {
      scope_id: scope.id,
      status: aggregated.status,
      matched_node_count: aggregated.matchedNodes.length,
    }
    if (aggregated.winning_locator_ids.length > 0) {
      scopeResult.winning_locator_ids = aggregated.winning_locator_ids
    }
    scopeResults.push(scopeResult)
    outcomes.set(scope.id, { ...aggregated, diagnostics: [] })
    elementsByScope.set(scope.id, aggregated.matchedNodes)
  }

  const requiredById = new Map(pageRule.scopes.map(scope => [scope.id, scope.required === true]))
  const pageStatus = aggregatePageRule(scopeResults, requiredById)
  const processingScopes = computeProcessingScopes(selection.order, outcomes, selection.overlap_policy)
  const pageRuleResults: PageRuleResult[] = [{
    rule_set_id: ruleSet.id,
    page_rule_id: pageRule.id,
    status: pageStatus,
    selected: true,
    scopes: scopeResults,
  }]

  return {
    rule_list_valid: true,
    rule_list_id: doc.meta.id,
    rule_list_version: doc.meta.version,
    rule_set_id: ruleSet.id,
    rule_set_version: ruleSet.version,
    page_rule_results: pageRuleResults,
    scope_results: scopeResults,
    processing_scopes: processingScopes,
    elements_by_scope: elementsByScope,
    diagnostics,
  }
}
