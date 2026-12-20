import type { ContextAdapter, Context, Diagnostic, FrameContextResolution, PageRule, ShadowContextResolution } from './types.js'
import type { DomRoot, LocatorCache } from './locators.js'
import { diag } from './validate.js'
import { resolveGroup } from './locators.js'

export interface ContextResult {
  status: 'resolved' | 'not-found' | 'invalid' | 'unsupported' | 'unavailable' | 'pending'
  roots: DomRoot[]
  diagnostics: Diagnostic[]
}

interface ChildRootResolution {
  roots: DomRoot[]
  unavailable: boolean
  pending: boolean
  unsupported: boolean
}

function defaultShadowResolution(host: Element): ShadowContextResolution {
  return host.shadowRoot ? { status: 'resolved', root: host.shadowRoot } : { status: 'pending' }
}

function defaultFrameResolution(host: Element): FrameContextResolution {
  const frameDocument = (host as HTMLIFrameElement).contentDocument
  return frameDocument ? { status: 'resolved', document: frameDocument } : { status: 'unavailable' }
}

function resolveShadowRoots(hosts: Element[], adapter?: ContextAdapter): ChildRootResolution {
  const resolution: ChildRootResolution = { roots: [], unavailable: false, pending: false, unsupported: false }
  for (const host of hosts) {
    const result = adapter?.resolveShadow?.(host) ?? defaultShadowResolution(host)
    if (result.status === 'resolved' && result.root) {
      resolution.roots.push({ kind: 'shadow', document: host.ownerDocument, rootNode: result.root })
      continue
    }
    if (result.status === 'unavailable') {
      resolution.unavailable = true
    }
    else if (result.status === 'unsupported') {
      resolution.unsupported = true
    }
    else {
      resolution.pending = true
    }
  }
  return resolution
}

function resolveFrameRoots(hosts: Element[], adapter?: ContextAdapter): ChildRootResolution {
  const resolution: ChildRootResolution = { roots: [], unavailable: false, pending: false, unsupported: false }
  for (const host of hosts) {
    const result = adapter?.resolveFrame?.(host) ?? defaultFrameResolution(host)
    if (result.status === 'resolved' && result.document) {
      resolution.roots.push({ kind: 'frame', document: result.document, rootNode: result.document })
      continue
    }
    if (result.status === 'unavailable') {
      resolution.unavailable = true
    }
    else if (result.status === 'unsupported') {
      resolution.unsupported = true
    }
    else {
      resolution.pending = true
    }
  }
  return resolution
}

function childRootsFor(context: Context, hosts: Element[], adapter?: ContextAdapter): ChildRootResolution {
  if (context.type === 'shadow') {
    return resolveShadowRoots(hosts, adapter)
  }
  if (context.type === 'frame') {
    return resolveFrameRoots(hosts, adapter)
  }
  return { roots: [], unavailable: false, pending: false, unsupported: true }
}

function entryFailure(id: string, status: ContextResult['status'], diagnostics: Diagnostic[]): ContextResult {
  const result = [...diagnostics]
  const codeByStatus: Partial<Record<ContextResult['status'], string>> = {
    'not-found': 'context-not-found',
    'unavailable': 'context-unavailable',
    'unsupported': 'unsupported-context',
  }
  const code = codeByStatus[status]
  if (code) {
    result.push(diag(code, { object_id: id }))
  }
  return { status, roots: [], diagnostics: result }
}

function childContextResult(id: string, resolution: ChildRootResolution, diagnostics: Diagnostic[]): ContextResult {
  if (resolution.roots.length > 0) {
    return { status: 'resolved', roots: resolution.roots, diagnostics }
  }
  if (resolution.unsupported) {
    return entryFailure(id, 'unsupported', diagnostics)
  }
  if (resolution.unavailable) {
    return entryFailure(id, 'unavailable', diagnostics)
  }
  if (resolution.pending) {
    return { status: 'pending', roots: [], diagnostics }
  }
  return entryFailure(id, 'not-found', diagnostics)
}

export function resolveContexts(
  pageRule: PageRule,
  mainRoot: DomRoot,
  adapter: ContextAdapter | undefined,
  cache: LocatorCache,
): Map<string, ContextResult> {
  const definitions = pageRule.contexts ?? []
  const byId = new Map(definitions.map(context => [context.id, context]))
  const results = new Map<string, ContextResult>()

  const resolve = (id: string, stack = new Set<string>()): ContextResult => {
    const cached = results.get(id)
    if (cached) {
      return cached
    }
    const definition = byId.get(id)
    if (!definition) {
      const result: ContextResult = { status: 'not-found', roots: [], diagnostics: [] }
      results.set(id, result)
      return result
    }
    if (definition.parent == null) {
      const result: ContextResult = { status: 'resolved', roots: [mainRoot], diagnostics: [] }
      results.set(id, result)
      return result
    }
    if (stack.has(id)) {
      const result: ContextResult = { status: 'invalid', roots: [], diagnostics: [diag('cycle-detected')] }
      results.set(id, result)
      return result
    }
    stack.add(id)
    const parent = resolve(definition.parent, stack)
    if (parent.status !== 'resolved') {
      const result: ContextResult = { status: parent.status, roots: [], diagnostics: [...parent.diagnostics] }
      results.set(id, result)
      return result
    }
    if (!definition.entry) {
      const result = entryFailure(id, 'not-found', [])
      results.set(id, result)
      return result
    }

    const entry = resolveGroup(
      { locators: definition.entry.locators, cardinality: definition.entry.cardinality, exclude: definition.entry.exclude },
      parent,
      null,
      cache,
    )
    if (entry.status !== 'matched') {
      const result = entryFailure(id, entry.status, entry.diagnostics)
      results.set(id, result)
      return result
    }

    const roots = childRootsFor(definition, entry.matchedNodes, adapter)
    const result = childContextResult(id, roots, entry.diagnostics)
    results.set(id, result)
    return result
  }

  for (const context of definitions) {
    resolve(context.id)
  }
  return results
}
