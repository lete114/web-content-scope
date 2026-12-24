import type { Diagnostic } from './types.js'
import { DIAGNOSTIC_CODE, UPDATE_FORMAT } from './constants.js'
import { diag } from './diagnostic.js'
import { validateMeta } from './meta.js'

const SHA256_RE = /^[0-9a-f]{64}$/

/**
 * Validate `wcs-update/1.0` update metadata without fetching anything.
 * Checks format, the shared `meta` structure, and the sha256 digest format.
 */
export function validateUpdateMetadata(metadata: unknown): { valid: boolean, diagnostics: Diagnostic[] } {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return { valid: false, diagnostics: [diag(DIAGNOSTIC_CODE.invalidUpdateMetadata, { message: 'update metadata must be an object' })] }
  }
  const source = metadata as { format?: unknown, meta?: unknown, sha256?: unknown }
  const diagnostics: Diagnostic[] = []
  if (source.format !== UPDATE_FORMAT) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidUpdateMetadata, { path: 'format' }))
  }
  diagnostics.push(...validateMeta(source.meta, DIAGNOSTIC_CODE.invalidUpdateMetadata, 'meta'))
  if (typeof source.sha256 !== 'string' || !SHA256_RE.test(source.sha256)) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidUpdateMetadata, { path: 'sha256' }))
  }
  return { valid: diagnostics.length === 0, diagnostics }
}
