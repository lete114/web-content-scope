import type { ContextResolutionStatus } from './constants.js'
import type { ContextAdapter, ContextStep, Diagnostic, FrameContextResolution, ShadowContextResolution } from './types.js'
import type { DomRoot } from './locators.js'
import { CONTEXT_RESOLUTION_STATUS, CONTEXT_TYPE, DIAGNOSTIC_CODE, DOM_ROOT_KIND, RULE_STATUS } from './constants.js'
import { diag } from './diagnostic.js'
import { resolveLocatorList } from './locators.js'

export type ContextChainStatus = ContextResolutionStatus | typeof RULE_STATUS.notFound | typeof RULE_STATUS.invalid

export interface ContextResolution {
  status: ContextChainStatus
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
  return host.shadowRoot
    ? { status: CONTEXT_RESOLUTION_STATUS.resolved, root: host.shadowRoot }
    : { status: CONTEXT_RESOLUTION_STATUS.pending }
}

function defaultFrameResolution(host: Element): FrameContextResolution {
  const frameDocument = (host as HTMLIFrameElement).contentDocument
  return frameDocument
    ? { status: CONTEXT_RESOLUTION_STATUS.resolved, document: frameDocument }
    : { status: CONTEXT_RESOLUTION_STATUS.unavailable }
}

function enterShadow(hosts: Element[], adapter?: ContextAdapter): ChildRootResolution {
  const resolution: ChildRootResolution = { roots: [], unavailable: false, pending: false, unsupported: false }
  for (const host of hosts) {
    const result = adapter?.resolveShadow?.(host) ?? defaultShadowResolution(host)
    if (result.status === CONTEXT_RESOLUTION_STATUS.resolved && result.root) {
      resolution.roots.push({ kind: DOM_ROOT_KIND.shadow, document: host.ownerDocument, rootNode: result.root })
      continue
    }
    if (result.status === CONTEXT_RESOLUTION_STATUS.unavailable) {
      resolution.unavailable = true
    }
    else if (result.status === CONTEXT_RESOLUTION_STATUS.unsupported) {
      resolution.unsupported = true
    }
    else {
      resolution.pending = true
    }
  }
  return resolution
}

function enterFrame(hosts: Element[], adapter?: ContextAdapter): ChildRootResolution {
  const resolution: ChildRootResolution = { roots: [], unavailable: false, pending: false, unsupported: false }
  for (const host of hosts) {
    const result = adapter?.resolveFrame?.(host) ?? defaultFrameResolution(host)
    if (result.status === CONTEXT_RESOLUTION_STATUS.resolved && result.document) {
      resolution.roots.push({ kind: DOM_ROOT_KIND.frame, document: result.document, rootNode: result.document })
      continue
    }
    if (result.status === CONTEXT_RESOLUTION_STATUS.unavailable) {
      resolution.unavailable = true
    }
    else if (result.status === CONTEXT_RESOLUTION_STATUS.unsupported) {
      resolution.unsupported = true
    }
    else {
      resolution.pending = true
    }
  }
  return resolution
}

function applyStep(step: ContextStep, roots: DomRoot[], adapter?: ContextAdapter): ContextResolution {
  const find = resolveLocatorList(step.find, roots)
  if (find.status === RULE_STATUS.notFound) {
    return { status: RULE_STATUS.notFound, roots: [], diagnostics: [diag(DIAGNOSTIC_CODE.contextNotFound)] }
  }
  if (find.status === RULE_STATUS.invalid) {
    const diagnostics = find.diagnostics.length > 0
      ? find.diagnostics
      : [diag(DIAGNOSTIC_CODE.invalidContext, { message: 'context.find locator is invalid' })]
    return { status: RULE_STATUS.invalid, roots: [], diagnostics }
  }

  const resolution = step.type === CONTEXT_TYPE.shadow
    ? enterShadow(find.nodes, adapter)
    : enterFrame(find.nodes, adapter)

  if (resolution.roots.length > 0) {
    return { status: CONTEXT_RESOLUTION_STATUS.resolved, roots: resolution.roots, diagnostics: [] }
  }
  if (resolution.unsupported) {
    return { status: CONTEXT_RESOLUTION_STATUS.unsupported, roots: [], diagnostics: [] }
  }
  if (resolution.unavailable) {
    return { status: CONTEXT_RESOLUTION_STATUS.unavailable, roots: [], diagnostics: [diag(DIAGNOSTIC_CODE.contextUnavailable)] }
  }
  if (resolution.pending) {
    return { status: CONTEXT_RESOLUTION_STATUS.pending, roots: [], diagnostics: [] }
  }
  return { status: RULE_STATUS.notFound, roots: [], diagnostics: [diag(DIAGNOSTIC_CODE.contextNotFound)] }
}

export function resolveContextChain(steps: ContextStep[] | undefined, mainRoot: DomRoot, adapter?: ContextAdapter): ContextResolution {
  let roots = [mainRoot]
  if (!steps || steps.length === 0) {
    return { status: CONTEXT_RESOLUTION_STATUS.resolved, roots, diagnostics: [] }
  }
  for (const step of steps) {
    const result = applyStep(step, roots, adapter)
    if (result.status !== CONTEXT_RESOLUTION_STATUS.resolved) {
      return result
    }
    roots = result.roots
  }
  return { status: CONTEXT_RESOLUTION_STATUS.resolved, roots, diagnostics: [] }
}
