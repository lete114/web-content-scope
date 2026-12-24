import type { DomRootKind } from './constants.js'
import type { Diagnostic, Locator } from './types.js'
import { DIAGNOSTIC_CODE, LOCATOR_TYPE, RULE_STATUS } from './constants.js'
import { diag } from './diagnostic.js'

export type LocatorStatus = typeof RULE_STATUS.matched | typeof RULE_STATUS.notFound | typeof RULE_STATUS.invalid

export interface DomRoot {
  kind: DomRootKind
  document: Document
  rootNode: Document | ShadowRoot
}

export interface LocatorResult {
  status: LocatorStatus
  nodes: Element[]
  diagnostics: Diagnostic[]
}

export interface LocatorListResult {
  status: LocatorStatus
  nodes: Element[]
  matched_locator?: string
  diagnostics: Diagnostic[]
}

export function locatorLabel(locator: Locator): string {
  if (typeof locator.name === 'string' && locator.name.length > 0) {
    return locator.name
  }
  return typeof locator.value === 'string' ? locator.value : JSON.stringify(locator.value)
}

function resolveCss(locator: Locator, roots: DomRoot[]): Element[] {
  const nodes: Element[] = []
  const seen = new Set<Element>()
  for (const root of roots) {
    for (const element of Array.from(root.rootNode.querySelectorAll(locator.value))) {
      if (!seen.has(element)) {
        seen.add(element)
        nodes.push(element)
      }
    }
  }
  return nodes
}

function resolveXPath(locator: Locator, roots: DomRoot[]): Element[] {
  const nodes: Element[] = []
  const seen = new Set<Element>()
  for (const root of roots) {
    const doc = root.document
    const view = doc.defaultView
    const globalXPathResult = (globalThis as unknown as { XPathResult?: { ORDERED_NODE_SNAPSHOT_TYPE: number } }).XPathResult
    const resultType = view?.XPathResult.ORDERED_NODE_SNAPSHOT_TYPE ?? globalXPathResult?.ORDERED_NODE_SNAPSHOT_TYPE ?? 7
    const snapshot = doc.evaluate(locator.value, root.rootNode as Node, null, resultType, null)
    for (let i = 0; i < snapshot.snapshotLength; i++) {
      const node = snapshot.snapshotItem(i)
      if (node?.nodeType === 1) {
        const element = node as Element
        if (!seen.has(element)) {
          seen.add(element)
          nodes.push(element)
        }
      }
    }
  }
  return nodes
}

export function resolveLocator(locator: Locator, roots: DomRoot[]): LocatorResult {
  try {
    const nodes = locator.type === LOCATOR_TYPE.css
      ? resolveCss(locator, roots)
      : locator.type === LOCATOR_TYPE.xpath
        ? resolveXPath(locator, roots)
        : null
    if (nodes === null) {
      return {
        status: RULE_STATUS.invalid,
        nodes: [],
        diagnostics: [diag(DIAGNOSTIC_CODE.invalidLocator, { message: `unsupported locator type ${locator.type}` })],
      }
    }
    return {
      status: nodes.length === 0 ? RULE_STATUS.notFound : RULE_STATUS.matched,
      nodes,
      diagnostics: [],
    }
  }
  catch (err) {
    return {
      status: RULE_STATUS.invalid,
      nodes: [],
      diagnostics: [diag(DIAGNOSTIC_CODE.invalidLocator, { message: err instanceof Error ? err.message : String(err) })],
    }
  }
}

export function resolveLocatorList(locators: Locator[], roots: DomRoot[]): LocatorListResult {
  const invalidDiagnostics: Diagnostic[] = []
  for (const locator of locators) {
    const result = resolveLocator(locator, roots)
    if (result.status === RULE_STATUS.matched) {
      return {
        status: RULE_STATUS.matched,
        nodes: result.nodes,
        matched_locator: locatorLabel(locator),
        diagnostics: [],
      }
    }
    if (result.status === RULE_STATUS.invalid) {
      invalidDiagnostics.push(...result.diagnostics)
    }
  }
  return {
    status: invalidDiagnostics.length > 0 ? RULE_STATUS.invalid : RULE_STATUS.notFound,
    nodes: [],
    diagnostics: invalidDiagnostics,
  }
}

/** Resolve all exclude locators and union their matches; invalid locators fail the rule. */
export function resolveExcludeLocators(locators: Locator[], roots: DomRoot[]): { status: 'valid' | 'invalid', nodes: Element[], diagnostics: Diagnostic[] } {
  const nodes: Element[] = []
  const seen = new Set<Element>()
  for (const locator of locators) {
    const result = resolveLocator(locator, roots)
    if (result.status === RULE_STATUS.invalid) {
      return { status: 'invalid', nodes: [], diagnostics: result.diagnostics }
    }
    if (result.status === RULE_STATUS.matched) {
      for (const node of result.nodes) {
        if (!seen.has(node)) {
          seen.add(node)
          nodes.push(node)
        }
      }
    }
  }
  return { status: 'valid', nodes, diagnostics: [] }
}
