import type { RuleStatus } from './constants.js'
import type { Diagnostic, EvaluationResult, Rule, RuleList, RuleResult, SerializedEvaluationResult } from './types.js'
import type { EvaluateOptions } from './types.js'
import type { DomRoot } from './locators.js'
import { CONTEXT_RESOLUTION_STATUS, DIAGNOSTIC_CODE, DIAGNOSTIC_SEVERITY, DOM_ROOT_KIND, RULE_STATUS, RULE_TYPE } from './constants.js'
import { diag } from './diagnostic.js'
import { resolveContextChain } from './contexts.js'
import { resolveExcludeLocators, resolveLocatorList } from './locators.js'
import { selectMatch } from './urlMatch.js'
import { validateRuleList } from './validate.js'

function emptyResult(ruleList: unknown, diagnostics: Diagnostic[], valid: boolean): EvaluationResult {
  const source = (ruleList && typeof ruleList === 'object') ? ruleList as Partial<RuleList> : {}
  return {
    valid,
    id: source.meta?.id ?? '',
    version: source.meta?.version ?? '',
    results: [],
    elements_by_rule: new Map(),
    excluded_by_rule: new Map(),
    diagnostics,
  }
}

function ruleResultBase(rule: Rule): Pick<RuleResult, 'name' | 'type'> {
  return rule.type === RULE_TYPE.exclude
    ? { name: rule.name, type: RULE_TYPE.exclude }
    : { name: rule.name }
}

/**
 * Remove runtime-only DOM references (`elements_by_rule`) from an evaluation
 * result so it can be serialized as JSON or checked against the result schema.
 */
export function serializeEvaluationResult(result: EvaluationResult): SerializedEvaluationResult {
  return {
    valid: result.valid,
    id: result.id,
    version: result.version,
    ...(result.match_id !== undefined ? { match_id: result.match_id } : {}),
    results: result.results,
    diagnostics: result.diagnostics,
  }
}

/**
 * Evaluate a RuleList against a page.
 *
 * Steps: validate the RuleList, select the most specific matching URL match,
 * resolve each enabled rule's context chain and locators, and return per-rule
 * results. Consumer selection/overlap handling is left to the consumer.
 */
export function evaluatePage(ruleList: RuleList, options: EvaluateOptions): EvaluationResult {
  const validation = validateRuleList(ruleList)
  if (!validation.valid) {
    return emptyResult(ruleList, validation.diagnostics, false)
  }

  const selection = selectMatch(ruleList.matches, options.url)
  if (selection.conflict) {
    return emptyResult(ruleList, [diag(DIAGNOSTIC_CODE.matchConflict)], true)
  }
  const winner = selection.match
  if (!winner) {
    return emptyResult(ruleList, [], true)
  }

  const diagnostics: Diagnostic[] = (selection.superseded ?? []).map(index =>
    diag(DIAGNOSTIC_CODE.matchSuperseded, { severity: DIAGNOSTIC_SEVERITY.info, path: `matches[${index}]` }),
  )
  const results: RuleResult[] = []
  const elementsByRule = new Map<string, Element[]>()
  const excludedByRule = new Map<string, Element[]>()
  const mainRoot: DomRoot = { kind: DOM_ROOT_KIND.document, document: options.document, rootNode: options.document }

  for (const rule of ruleList.rules) {
    if (rule.match !== winner.id || rule.enabled === false) {
      continue
    }

    const context = resolveContextChain(rule.context, mainRoot, options.contextAdapter)
    if (context.status !== CONTEXT_RESOLUTION_STATUS.resolved) {
      results.push({
        ...ruleResultBase(rule),
        status: context.status as RuleStatus,
        matched_count: 0,
        diagnostics: context.diagnostics,
      })
      elementsByRule.set(rule.name, [])
      excludedByRule.set(rule.name, [])
      continue
    }

    const resolved = resolveLocatorList(rule.locators, context.roots)
    if (rule.type === RULE_TYPE.exclude) {
      if (resolved.status === RULE_STATUS.matched) {
        results.push({
          ...ruleResultBase(rule),
          status: RULE_STATUS.matched,
          matched_count: resolved.nodes.length,
          ...(resolved.matched_locator !== undefined ? { matched_locator: resolved.matched_locator } : {}),
          diagnostics: [],
        })
        elementsByRule.set(rule.name, resolved.nodes)
      }
      else {
        results.push({
          ...ruleResultBase(rule),
          status: resolved.status === RULE_STATUS.invalid ? RULE_STATUS.invalid : RULE_STATUS.notFound,
          matched_count: 0,
          diagnostics: resolved.diagnostics,
        })
        elementsByRule.set(rule.name, [])
      }
      excludedByRule.set(rule.name, [])
      continue
    }

    if (resolved.status === RULE_STATUS.matched) {
      let excludedNodes: Element[] = []
      if (rule.exclude && rule.exclude.length > 0) {
        const excluded = resolveExcludeLocators(rule.exclude, context.roots)
        if (excluded.status === RULE_STATUS.invalid) {
          results.push({
            ...ruleResultBase(rule),
            status: RULE_STATUS.invalid,
            matched_count: 0,
            diagnostics: excluded.diagnostics,
          })
          elementsByRule.set(rule.name, [])
          excludedByRule.set(rule.name, [])
          continue
        }
        excludedNodes = excluded.nodes.filter(node =>
          resolved.nodes.some(matched => matched === node || matched.contains(node)),
        )
      }
      results.push({
        ...ruleResultBase(rule),
        status: RULE_STATUS.matched,
        matched_count: resolved.nodes.length,
        ...(resolved.matched_locator !== undefined ? { matched_locator: resolved.matched_locator } : {}),
        diagnostics: [],
      })
      elementsByRule.set(rule.name, resolved.nodes)
      excludedByRule.set(rule.name, excludedNodes)
    }
    else {
      results.push({
        ...ruleResultBase(rule),
        status: resolved.status === RULE_STATUS.invalid ? RULE_STATUS.invalid : RULE_STATUS.notFound,
        matched_count: 0,
        diagnostics: resolved.diagnostics,
      })
      elementsByRule.set(rule.name, [])
      excludedByRule.set(rule.name, [])
    }
  }

  return {
    valid: true,
    id: ruleList.meta.id,
    version: ruleList.meta.version,
    match_id: winner.id,
    results,
    elements_by_rule: elementsByRule,
    excluded_by_rule: excludedByRule,
    diagnostics,
  }
}
