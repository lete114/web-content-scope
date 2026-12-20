import type { GroupResult } from './locators.js'
import type { Diagnostic, PageRuleStatus, ScopeResult, ScopeStatus } from './types.js'

export interface ScopeOutcome {
  status: ScopeStatus
  matchedNodes: Element[]
  winning_locator_ids: string[]
  diagnostics: Diagnostic[]
}

function anyStatus<T extends { status: string }>(items: T[], status: string): boolean {
  return items.some(item => item.status === status)
}

export function aggregateScope(groupResults: GroupResult[]): {
  status: ScopeStatus
  matchedNodes: Element[]
  winning_locator_ids: string[]
} {
  const required = groupResults.filter(group => group.required)
  const optional = groupResults.filter(group => !group.required)
  const requiredAllMatched = required.every(group => group.status === 'matched')

  const status = resolveScopeStatus(required, optional, requiredAllMatched, groupResults)
  const matchedNodes = status === 'matched' || status === 'partial'
    ? collectMatchedNodes(groupResults)
    : []
  const winning_locator_ids = groupResults
    .filter(group => group.status === 'matched')
    .flatMap(group => group.winning_locator_ids)

  return { status, matchedNodes, winning_locator_ids }
}

function resolveScopeStatus(
  required: GroupResult[],
  optional: GroupResult[],
  requiredAllMatched: boolean,
  allGroups: GroupResult[],
): ScopeStatus {
  if (anyStatus(required, 'invalid')) {
    return 'invalid'
  }
  if (anyStatus(required, 'unsupported')) {
    return 'unsupported'
  }
  if (anyStatus(required, 'unavailable')) {
    return 'unavailable'
  }
  if (anyStatus(required, 'pending') || (requiredAllMatched && anyStatus(optional, 'pending'))) {
    return 'pending'
  }
  if (required.length > 0 && required.every(group => group.status === 'not-found')) {
    return 'not-found'
  }
  if (anyStatus(required, 'not-found')) {
    return 'invalid'
  }
  const anyMatched = anyStatus(allGroups, 'matched')
  if (required.length === 0 && !anyMatched) {
    return 'not-found'
  }
  const optionalFailed = optional.some(group => group.status !== 'matched')
  return optionalFailed ? 'partial' : 'matched'
}

function collectMatchedNodes(groupResults: GroupResult[]): Element[] {
  const nodes: Element[] = []
  const seen = new Set<Element>()
  for (const group of groupResults) {
    if (group.status !== 'matched') {
      continue
    }
    for (const node of group.matchedNodes) {
      if (!seen.has(node)) {
        seen.add(node)
        nodes.push(node)
      }
    }
  }
  return nodes
}

export function aggregatePageRule(scope_results: ScopeResult[], requiredById: Map<string, boolean>): PageRuleStatus {
  const required = scope_results.filter(result => requiredById.get(result.scope_id) === true && result.status !== 'not-evaluated')
  const precedence: Array<[ScopeStatus, PageRuleStatus]> = [
    ['invalid', 'invalid'],
    ['unsupported', 'unsupported'],
    ['unavailable', 'unavailable'],
    ['pending', 'pending'],
    ['not-found', 'invalid'],
    ['partial', 'partial'],
  ]
  for (const [scopeStatus, pageStatus] of precedence) {
    if (required.some(result => result.status === scopeStatus)) {
      return pageStatus
    }
  }
  return 'matched'
}
