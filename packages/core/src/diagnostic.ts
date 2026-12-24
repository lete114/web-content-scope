import type { DiagnosticCode } from './constants.js'
import type { Diagnostic } from './types.js'
import { DIAGNOSTIC_SEVERITY } from './constants.js'

/** Create a diagnostic object with default severity `"error"`. */
export function diag(code: DiagnosticCode, extra: Partial<Diagnostic> = {}): Diagnostic {
  return { code, severity: DIAGNOSTIC_SEVERITY.error, ...extra }
}
