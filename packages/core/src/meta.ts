import type { DiagnosticCode } from './constants.js'
import type { Diagnostic, RuleListMeta } from './types.js'
import { diag } from './diagnostic.js'

export const ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/
export const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9a-z.-]+)?(?:\+[0-9a-z.-]+)?$/i

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

export function validateMeta(meta: unknown, code: DiagnosticCode, prefix = 'meta'): Diagnostic[] {
  if (!isRecord(meta)) {
    return [diag(code, { path: prefix, message: 'meta must be an object' })]
  }
  const source = meta as Partial<RuleListMeta>
  const diagnostics: Diagnostic[] = []
  if (typeof source.id !== 'string' || !ID_RE.test(source.id)) {
    diagnostics.push(diag(code, { path: `${prefix}.id` }))
  }
  if (typeof source.version !== 'string' || !SEMVER_RE.test(source.version)) {
    diagnostics.push(diag(code, { path: `${prefix}.version` }))
  }
  for (const key of ['title', 'description'] as const) {
    if (source[key] !== undefined && typeof source[key] !== 'string') {
      diagnostics.push(diag(code, { path: `${prefix}.${key}` }))
    }
  }
  for (const key of ['update_url', 'download_url'] as const) {
    const value = source[key]
    if (value !== undefined && (typeof value !== 'string' || !/^https?:\/\//.test(value))) {
      diagnostics.push(diag(code, { path: `${prefix}.${key}` }))
    }
  }
  return diagnostics
}
