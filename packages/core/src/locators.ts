import type { Diagnostic, Locator, LocatorGroup, Scope } from './types.js'
import { CORE_CARDINALITY, diag } from './validate.js'

export interface DomRoot {
  kind: 'document' | 'shadow' | 'frame'
  document: Document
  rootNode: Document | ShadowRoot
}

export type GroupStatus = 'matched' | 'not-found' | 'invalid' | 'unsupported' | 'unavailable' | 'pending'

export interface LocatorResult {
  status: 'matched' | 'not-found' | 'invalid' | 'unsupported' | 'unavailable'
  nodes: Element[]
  diagnostics: Diagnostic[]
}

export interface GroupResult {
  required: boolean
  status: GroupStatus
  matchedNodes: Element[]
  winning_locator_ids: string[]
  diagnostics: Diagnostic[]
}

interface TextIndex {
  normalized: string
  ranges: Map<Element, { start: number, end: number }>
}

export interface LocatorCache {
  elements: WeakMap<Document | ShadowRoot, Element[]>
  text: WeakMap<Document | ShadowRoot, TextIndex>
}

const GROUP_FAILURE_PRECEDENCE: GroupStatus[] = ['unsupported', 'unavailable', 'invalid', 'not-found']

const IMPLICIT_ROLES: Record<string, string> = {
  button: 'button',
  img: 'img',
  nav: 'navigation',
  main: 'main',
  article: 'article',
  aside: 'complementary',
  ul: 'list',
  ol: 'list',
  li: 'listitem',
}

const ATTRIBUTE_OPERATORS: Record<string, (actual: string, expected: string) => boolean> = {
  exists: () => true,
  equals: (actual, expected) => actual === expected,
  includes: (actual, expected) => actual.split(/\s+/).includes(expected),
  prefix: (actual, expected) => actual.startsWith(expected),
  suffix: (actual, expected) => actual.endsWith(expected),
  contains: (actual, expected) => actual.includes(expected),
}

export function createLocatorCache(): LocatorCache {
  return {
    elements: new WeakMap(),
    text: new WeakMap(),
  }
}

export function normalizeText(text: string | null | undefined): string {
  return (text ?? '').replace(/\s+/g, ' ').trim()
}

function implicitRole(el: Element): string | null {
  const tag = el.tagName.toLowerCase()
  if (/^h[1-6]$/.test(tag)) {
    return 'heading'
  }
  if (tag === 'a' && el.hasAttribute('href')) {
    return 'link'
  }
  return IMPLICIT_ROLES[tag] ?? null
}

function accessibleName(el: Element): string {
  const label = el.getAttribute('aria-label')
  return normalizeText(label ?? el.textContent)
}

function elementList(rootNode: Document | ShadowRoot, cache?: LocatorCache): Element[] {
  if (!cache) {
    return Array.from(rootNode.querySelectorAll('*'))
  }
  const cached = cache.elements.get(rootNode)
  if (cached) {
    return cached
  }
  const elements = Array.from(rootNode.querySelectorAll('*'))
  cache.elements.set(rootNode, elements)
  return elements
}

function buildTextIndex(rootNode: Document | ShadowRoot): TextIndex {
  const chars: string[] = []
  const ranges = new Map<Element, { start: number, end: number }>()
  let started = false
  let pendingSpace = false

  const emitText = (text: string): void => {
    for (let i = 0; i < text.length; i++) {
      const char = text[i]!
      if (/\s/.test(char)) {
        if (started) {
          pendingSpace = true
        }
        continue
      }
      if (pendingSpace) {
        chars.push(' ')
        pendingSpace = false
      }
      chars.push(char)
      started = true
    }
  }

  const walk = (node: Node): void => {
    if (node.nodeType === 3) {
      emitText(node.nodeValue ?? '')
      return
    }
    if (node.nodeType === 1) {
      const element = node as Element
      const start = chars.length
      for (const child of Array.from(node.childNodes)) {
        walk(child)
      }
      ranges.set(element, { start, end: chars.length })
      return
    }
    if (node.nodeType === 9 || node.nodeType === 11) {
      for (const child of Array.from(node.childNodes)) {
        walk(child)
      }
    }
  }

  walk(rootNode)
  return { normalized: chars.join(''), ranges }
}

function textIndex(rootNode: Document | ShadowRoot, cache?: LocatorCache): TextIndex {
  if (!cache) {
    return buildTextIndex(rootNode)
  }
  const cached = cache.text.get(rootNode)
  if (cached) {
    return cached
  }
  const index = buildTextIndex(rootNode)
  cache.text.set(rootNode, index)
  return index
}

function resolveCss(locator: Locator, root: DomRoot): Element[] {
  return Array.from(root.rootNode.querySelectorAll(String(locator.value)))
}

function resolveXPath(locator: Locator, root: DomRoot): Element[] {
  const doc = root.document
  const xpathResult = doc.defaultView?.XPathResult
    ?? (globalThis as unknown as { XPathResult?: { ORDERED_NODE_SNAPSHOT_TYPE: number } }).XPathResult
  const resultType = xpathResult?.ORDERED_NODE_SNAPSHOT_TYPE ?? 7
  const snapshot = doc.evaluate(String(locator.value), root.rootNode as Node, null, resultType, null)
  const elements: Element[] = []
  for (let i = 0; i < snapshot.snapshotLength; i++) {
    const node = snapshot.snapshotItem(i)
    if (node?.nodeType === 1) {
      elements.push(node as Element)
    }
  }
  return elements
}

function findOccurrences(haystack: string, needle: string): number[] {
  if (needle.length === 0) {
    return []
  }
  const occurrences: number[] = []
  let from = 0
  while (from <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, from)
    if (found === -1) {
      break
    }
    occurrences.push(found)
    from = found + Math.max(1, needle.length)
  }
  return occurrences
}

function hasOccurrenceInRange(occurrences: number[], needleLength: number, start: number, end: number): boolean {
  let low = 0
  let high = occurrences.length - 1
  let foundIndex = -1
  while (low <= high) {
    const mid = (low + high) >> 1
    if (occurrences[mid]! >= start) {
      foundIndex = mid
      high = mid - 1
    }
    else {
      low = mid + 1
    }
  }
  return foundIndex !== -1 && occurrences[foundIndex]! + needleLength <= end
}

function trimRange(haystack: string, start: number, end: number): [number, number] {
  let trimmedStart = start
  let trimmedEnd = end
  while (trimmedStart < trimmedEnd && haystack[trimmedStart] === ' ') {
    trimmedStart++
  }
  while (trimmedEnd > trimmedStart && haystack[trimmedEnd - 1] === ' ') {
    trimmedEnd--
  }
  return [trimmedStart, trimmedEnd]
}

function matchesAffixes(hay: string, needle: string, prefix: string | null, suffix: string | null, caseSensitive: boolean): boolean {
  const index = hay.indexOf(needle)
  if (index === -1) {
    return false
  }
  const normalize = (value: string): string => (caseSensitive ? value : value.toLowerCase())
  if (prefix != null) {
    const before = normalize(hay.slice(0, index).trimEnd())
    if (!before.endsWith(normalize(prefix))) {
      return false
    }
  }
  if (suffix != null) {
    const after = normalize(hay.slice(index + needle.length).trimStart())
    if (!after.startsWith(normalize(suffix))) {
      return false
    }
  }
  return true
}

function deepestMatches(matches: Element[]): Element[] {
  const hasMatchedDescendant = new Set<Element>()
  for (const el of matches) {
    let parent = el.parentElement
    while (parent) {
      hasMatchedDescendant.add(parent)
      parent = parent.parentElement
    }
  }
  return matches.filter(el => !hasMatchedDescendant.has(el))
}

function resolveText(locator: Locator, root: DomRoot, cache?: LocatorCache): Element[] {
  const options = locator.options ?? {}
  const mode = options.mode === 'contains' ? 'contains' : 'exact'
  const caseSensitive = options.caseSensitive !== false
  const needleRaw = normalizeText(String(locator.value))
  const needle = caseSensitive ? needleRaw : needleRaw.toLowerCase()
  const prefix = typeof options.prefix === 'string' ? normalizeText(options.prefix) : null
  const suffix = typeof options.suffix === 'string' ? normalizeText(options.suffix) : null

  const index = textIndex(root.rootNode, cache)
  const haystack = caseSensitive ? index.normalized : index.normalized.toLowerCase()
  const occurrences = mode === 'contains' ? findOccurrences(haystack, needle) : []

  const matches: Element[] = []
  for (const el of elementList(root.rootNode, cache)) {
    const range = index.ranges.get(el)
    if (!range) {
      continue
    }
    const [start, end] = trimRange(haystack, range.start, range.end)
    const matchesCore = mode === 'contains'
      ? hasOccurrenceInRange(occurrences, needle.length, start, end)
      : end - start === needle.length && haystack.startsWith(needle, start)
    if (!matchesCore) {
      continue
    }
    if (prefix == null && suffix == null) {
      matches.push(el)
      continue
    }
    if (matchesAffixes(haystack.slice(start, end), needle, prefix, suffix, caseSensitive)) {
      matches.push(el)
    }
  }
  return deepestMatches(matches)
}

function resolveRole(locator: Locator, root: DomRoot, cache?: LocatorCache): Element[] {
  const options = locator.options ?? {}
  const wantRole = String(locator.value)
  const wantName = typeof options.name === 'string' ? normalizeText(options.name) : null
  const nameMatch = options.nameMatch === 'contains' ? 'contains' : 'exact'
  return elementList(root.rootNode, cache).filter((el) => {
    const role = el.getAttribute('role') || implicitRole(el)
    if (role !== wantRole) {
      return false
    }
    if (wantName == null) {
      return true
    }
    const name = accessibleName(el)
    return nameMatch === 'contains' ? name.includes(wantName) : name === wantName
  })
}

function resolveAttribute(locator: Locator, root: DomRoot, cache?: LocatorCache): Element[] {
  const spec = (locator.value ?? {}) as { name?: string, operator?: string, value?: string, caseSensitive?: boolean }
  if (!spec.name) {
    return []
  }
  const operator = ATTRIBUTE_OPERATORS[spec.operator ?? 'exists'] ?? (() => false)
  const caseSensitive = spec.caseSensitive !== false
  const expectedRaw = spec.value ?? ''
  const expected = caseSensitive ? expectedRaw : expectedRaw.toLowerCase()
  return elementList(root.rootNode, cache).filter((el) => {
    if (!el.hasAttribute(spec.name!)) {
      return false
    }
    const actualRaw = el.getAttribute(spec.name!) ?? ''
    const actual = caseSensitive ? actualRaw : actualRaw.toLowerCase()
    return operator(actual, expected)
  })
}

type LocatorResolver = (locator: Locator, root: DomRoot, cache?: LocatorCache) => Element[]

const LOCATOR_RESOLVERS: Record<string, LocatorResolver> = {
  css: resolveCss,
  xpath: resolveXPath,
  text: resolveText,
  role: resolveRole,
  attribute: resolveAttribute,
}

export function resolveLocator(locator: Locator, contextRoots: DomRoot[], cache?: LocatorCache): LocatorResult {
  const resolver = LOCATOR_RESOLVERS[locator.type]
  if (!resolver) {
    return {
      status: 'unsupported',
      nodes: [],
      diagnostics: [diag('unsupported-locator', { object_id: locator.id })],
    }
  }

  try {
    const nodes: Element[] = []
    const seen = new Set<Element>()
    for (const root of contextRoots) {
      for (const element of resolver(locator, root, cache)) {
        if (!seen.has(element)) {
          seen.add(element)
          nodes.push(element)
        }
      }
    }
    return {
      status: nodes.length === 0 ? 'not-found' : 'matched',
      nodes,
      diagnostics: [],
    }
  }
  catch (err) {
    return {
      status: 'invalid',
      nodes: [],
      diagnostics: [diag('invalid-rule-list', { object_id: locator.id, message: err instanceof Error ? err.message : String(err) })],
    }
  }
}

function effectiveCardinality(
  group: Pick<LocatorGroup, 'cardinality'>,
  scope: Scope | null,
): { min: number, max: number, error?: boolean } {
  if (group.cardinality) {
    const min = group.cardinality.min ?? 0
    const max = group.cardinality.max ?? Number.POSITIVE_INFINITY
    return min > max ? { min, max, error: true } : { min, max }
  }
  let min = 0
  let max = Number.POSITIVE_INFINITY
  let declared = false
  for (const semantic of scope?.semantics ?? []) {
    const cardinality = CORE_CARDINALITY[semantic]
    if (!cardinality) {
      continue
    }
    declared = true
    min = Math.max(min, cardinality.min ?? 0)
    max = Math.min(max, cardinality.max ?? Number.POSITIVE_INFINITY)
  }
  return declared && min > max ? { min, max, error: true } : { min, max }
}

function applyExcludes(
  candidates: Element[],
  excludes: Locator[],
  contextRoots: DomRoot[],
  cache?: LocatorCache,
): { candidates: Element[], failure?: GroupStatus, diagnostics: Diagnostic[] } {
  let remaining = candidates
  const diagnostics: Diagnostic[] = []
  for (const excludeLocator of excludes) {
    const result = resolveLocator(excludeLocator, contextRoots, cache)
    diagnostics.push(...result.diagnostics)
    if (result.status === 'unsupported' || result.status === 'unavailable' || result.status === 'invalid') {
      return { candidates: [], failure: result.status, diagnostics }
    }
    if (result.status === 'matched') {
      remaining = remaining.filter(node => !result.nodes.some(excluded => excluded === node || excluded.contains(node)))
    }
  }
  return { candidates: remaining, diagnostics }
}

function validateCandidates(
  candidates: Element[],
  group: Pick<LocatorGroup, 'cardinality'>,
  scope: Scope | null,
  locatorId: string,
): { status: 'matched' | 'not-found' | 'invalid', diagnostics: Diagnostic[] } {
  const cardinality = effectiveCardinality(group, scope)
  if (cardinality.error) {
    return { status: 'invalid', diagnostics: [diag('invalid-cardinality')] }
  }
  const count = candidates.length
  if (count === 0) {
    return cardinality.max === 0
      ? { status: 'matched', diagnostics: [] }
      : { status: 'not-found', diagnostics: [] }
  }
  if (count < Math.max(1, cardinality.min)) {
    return { status: 'invalid', diagnostics: [diag('cardinality-insufficient', { object_id: locatorId })] }
  }
  if (cardinality.max !== Number.POSITIVE_INFINITY && count > cardinality.max) {
    const diagnostics = [diag('cardinality-exceeded', { object_id: locatorId })]
    if (cardinality.max === 1) {
      diagnostics.push(diag('ambiguous-match', { object_id: locatorId }))
    }
    return { status: 'invalid', diagnostics }
  }
  return { status: 'matched', diagnostics: [] }
}

function failedGroupResult(required: boolean, status: GroupStatus, diagnostics: Diagnostic[]): GroupResult {
  return { required, status, matchedNodes: [], winning_locator_ids: [], diagnostics }
}

export function resolveGroup(
  group: Pick<LocatorGroup, 'locators' | 'cardinality' | 'exclude'> & { required?: boolean },
  ctxResult: { status: string, roots: DomRoot[], diagnostics: Diagnostic[] },
  scope: Scope | null,
  cache?: LocatorCache,
): GroupResult {
  const required = group.required !== false
  if (ctxResult.status !== 'resolved') {
    return failedGroupResult(required, ctxResult.status as GroupStatus, [...ctxResult.diagnostics])
  }

  const failures: GroupStatus[] = []
  const diagnostics: Diagnostic[] = []

  for (const [index, locator] of group.locators.entries()) {
    const locatorId = locator.id ?? String(index)
    const locatorResult = resolveLocator(locator, ctxResult.roots, cache)
    const locatorDiagnostics = [...locatorResult.diagnostics]

    if (locatorResult.status !== 'matched') {
      failures.push(locatorResult.status)
      diagnostics.push(...locatorDiagnostics)
      continue
    }

    const excluded = applyExcludes(locatorResult.nodes, group.exclude ?? [], ctxResult.roots, cache)
    diagnostics.push(...locatorDiagnostics, ...excluded.diagnostics)
    if (excluded.failure) {
      failures.push(excluded.failure)
      continue
    }

    const validation = validateCandidates(excluded.candidates, group, scope, locatorId)
    diagnostics.push(...validation.diagnostics)
    if (validation.status === 'matched') {
      return {
        required,
        status: 'matched',
        matchedNodes: excluded.candidates,
        winning_locator_ids: [locatorId],
        diagnostics,
      }
    }
    failures.push(validation.status)
  }

  const status = GROUP_FAILURE_PRECEDENCE.find(item => failures.includes(item)) ?? 'not-found'
  return failedGroupResult(required, status, diagnostics)
}
