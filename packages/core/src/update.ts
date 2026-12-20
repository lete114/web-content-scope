import type { Diagnostic, UpdateMetadata } from './types.js'
import { diag } from './validate.js'

const ID_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)*$/
const SEMVER_RE = /^(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*)(?:-[0-9a-z.-]+)?(?:\+[0-9a-z.-]+)?$/i
const SHA256_RE = /^[0-9a-f]{64}$/
const RFC3339_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/

function invalid(path: string, message?: string): Diagnostic {
  return diag('invalid-update-metadata', { path, message })
}

/**
 * Validate `wcs-update/1.0` update metadata without fetching anything.
 * Checks required fields, the format identifier, ID, SemVer, HTTPS URL,
 * SHA-256 format, and optional `updated` / `notes` field types.
 */
export function validateUpdateMetadata(metadata: unknown): { valid: boolean, diagnostics: Diagnostic[] } {
  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    return { valid: false, diagnostics: [invalid('/', 'update metadata must be an object')] }
  }
  const source = metadata as Partial<UpdateMetadata>
  const diagnostics: Diagnostic[] = []
  if (source.format !== 'wcs-update/1.0') {
    diagnostics.push(invalid('/format'))
  }
  if (typeof source.id !== 'string' || !ID_RE.test(source.id)) {
    diagnostics.push(invalid('/id'))
  }
  if (typeof source.version !== 'string' || !SEMVER_RE.test(source.version)) {
    diagnostics.push(invalid('/version'))
  }
  if (typeof source.download_url !== 'string' || !source.download_url.startsWith('https://')) {
    diagnostics.push(invalid('/download_url'))
  }
  if (typeof source.sha256 !== 'string' || !SHA256_RE.test(source.sha256)) {
    diagnostics.push(invalid('/sha256'))
  }
  if (source.updated !== undefined) {
    const validDate = typeof source.updated === 'string'
      && RFC3339_RE.test(source.updated)
      && !Number.isNaN(Date.parse(source.updated))
    if (!validDate) {
      diagnostics.push(invalid('/updated'))
    }
  }
  if (source.notes !== undefined && typeof source.notes !== 'string') {
    diagnostics.push(invalid('/notes'))
  }
  return { valid: diagnostics.length === 0, diagnostics }
}
