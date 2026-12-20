import type { Diagnostic, OverlapPolicy, PageRule, Scope, ScopeSelection } from './types.js'
import type { ScopeOutcome } from './status.js'
import { diag } from './validate.js'

export interface SelectionResult {
  selected: Set<string>
  order: string[]
  overlap_policy: OverlapPolicy
  diagnostics: Diagnostic[]
}

const OVERLAP_POLICIES = new Set<OverlapPolicy>(['per-scope', 'outermost', 'innermost', 'priority'])

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every(item => typeof item === 'string')
}

function invalidSelection(): SelectionResult {
  return { selected: new Set(), order: [], overlap_policy: 'per-scope', diagnostics: [diag('selection-invalid')] }
}

function selectionIsValid(selection: ScopeSelection): boolean {
  if (selection.overlap_policy !== undefined && !OVERLAP_POLICIES.has(selection.overlap_policy)) {
    return false
  }
  if ((selection.semantic !== undefined && !isStringArray(selection.semantic))
    || (selection.scope_ids !== undefined && !isStringArray(selection.scope_ids))) {
    return false
  }
  const exclude = selection.exclude
  if (exclude === undefined) {
    return true
  }
  return !!exclude
    && typeof exclude === 'object'
    && !Array.isArray(exclude)
    && (exclude.semantic === undefined || isStringArray(exclude.semantic))
    && (exclude.scope_ids === undefined || isStringArray(exclude.scope_ids))
}

function preorderScopes(scopes: Scope[]): Scope[] {
  const children = new Map<string, Scope[]>()
  const roots: Scope[] = []
  for (const scope of scopes) {
    if (scope.parent == null) {
      roots.push(scope)
    }
    else {
      const list = children.get(scope.parent) ?? []
      list.push(scope)
      children.set(scope.parent, list)
    }
  }
  const ordered: Scope[] = []
  const visit = (scope: Scope): void => {
    ordered.push(scope)
    for (const child of children.get(scope.id) ?? []) {
      visit(child)
    }
  }
  for (const root of roots) {
    visit(root)
  }
  for (const scope of scopes) {
    if (!ordered.includes(scope)) {
      ordered.push(scope)
    }
  }
  return ordered
}

function matchesSemantic(scope: Scope, names: string[]): boolean {
  return names.some(name => (scope.semantics ?? []).includes(name))
}

export function selectScopes(pageRule: PageRule, selection: ScopeSelection | undefined, rule_set_id: string): SelectionResult {
  const scopes = pageRule.scopes ?? []
  const preorder = preorderScopes(scopes)
  if (!selection) {
    return {
      selected: new Set(preorder.map(scope => scope.id)),
      order: preorder.map(scope => scope.id),
      overlap_policy: 'per-scope',
      diagnostics: [],
    }
  }
  if (typeof selection !== 'object' || Array.isArray(selection) || !selectionIsValid(selection)) {
    return invalidSelection()
  }

  const semantic = selection.semantic ?? []
  const scope_ids = selection.scope_ids ?? []
  if (semantic.length === 0 && scope_ids.length === 0) {
    return invalidSelection()
  }

  const excludeSemantic = new Set(selection.exclude?.semantic ?? [])
  const excludeScopeIds = new Set(selection.exclude?.scope_ids ?? [])
  const qualified = (id: string): string => `${rule_set_id}#${id}`

  const isIncluded = (scope: Scope): boolean => {
    return scope_ids.includes(qualified(scope.id))
      || scope_ids.includes(scope.id)
      || matchesSemantic(scope, semantic)
  }
  const isExcluded = (scope: Scope): boolean => {
    return excludeScopeIds.has(qualified(scope.id))
      || excludeScopeIds.has(scope.id)
      || matchesSemantic(scope, [...excludeSemantic])
  }
  const order = preorder.filter(scope => isIncluded(scope) && !isExcluded(scope)).map(scope => scope.id)
  return {
    selected: new Set(order),
    order,
    overlap_policy: selection.overlap_policy ?? 'per-scope',
    diagnostics: [],
  }
}

interface ProcessingItem {
  id: string
  matchedNodes: Element[]
}

type OverlapHandler = (items: ProcessingItem[]) => string[]

function hasAncestorIn(nodes: Element[], others: Element[]): boolean {
  return nodes.every(node => others.some(other => other !== node && other.contains(node)))
}

function hasDescendantIn(nodes: Element[], others: Element[]): boolean {
  return nodes.some(node => others.some(other => other !== node && node.contains(other)))
}

const OVERLAP_HANDLERS: Record<OverlapPolicy, OverlapHandler> = {
  'per-scope': (items) => {
    const owned = new Set<Element>()
    const kept: string[] = []
    for (const item of items) {
      if (item.matchedNodes.some(node => !owned.has(node))) {
        kept.push(item.id)
        for (const node of item.matchedNodes) {
          owned.add(node)
        }
      }
    }
    return kept
  },
  'outermost': items => items
    .filter(item => !items.some(other => other.id !== item.id && hasAncestorIn(item.matchedNodes, other.matchedNodes)))
    .map(item => item.id),
  'innermost': items => items
    .filter(item => !items.some(other => other.id !== item.id && hasDescendantIn(item.matchedNodes, other.matchedNodes)))
    .map(item => item.id),
  'priority': (items) => {
    const covered: Element[] = []
    const kept: string[] = []
    for (const item of items) {
      const remaining = item.matchedNodes.filter(node => !covered.some(coveredNode => coveredNode === node || coveredNode.contains(node)))
      if (remaining.length > 0) {
        kept.push(item.id)
        covered.push(...item.matchedNodes)
      }
    }
    return kept
  },
}

export function computeProcessingScopes(order: string[], outcomes: Map<string, ScopeOutcome>, policy: OverlapPolicy): string[] {
  const items = order
    .map(id => ({ id, outcome: outcomes.get(id) }))
    .filter(({ outcome }) => !!outcome && outcome.matchedNodes.length > 0 && (outcome.status === 'matched' || outcome.status === 'partial'))
    .map(({ id, outcome }) => ({ id, matchedNodes: outcome!.matchedNodes }))
  const handler = OVERLAP_HANDLERS[policy] ?? OVERLAP_HANDLERS['per-scope']
  return handler(items)
}
