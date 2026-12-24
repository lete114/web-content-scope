import type { UrlPattern } from './types.js'
import { URL_PATTERN_COMPONENTS } from './constants.js'

/** Minimal compiled URL pattern interface used by the evaluator. */
export interface UrlPatternLike {
  test: (input: string) => boolean
}

type UrlPatternConstructor = new (init: Record<string, string>) => UrlPatternLike

function getUrlPatternConstructor(): UrlPatternConstructor | undefined {
  return (globalThis as unknown as { URLPattern?: UrlPatternConstructor }).URLPattern
}

/** Compile a WCS UrlPattern; returns `null` if URLPattern is unavailable or the pattern is invalid. */
export function createUrlPattern(pattern: UrlPattern): UrlPatternLike | null {
  const Constructor = getUrlPatternConstructor()
  if (!Constructor) {
    return null
  }
  try {
    const init: Record<string, string> = {}
    for (const [key, value] of Object.entries(pattern)) {
      if (value !== undefined) {
        init[key] = value
      }
    }
    return new Constructor(init)
  }
  catch {
    return null
  }
}

/** Return true when `pattern` is an object accepted by the URLPattern constructor. */
export function isValidUrlPattern(pattern: unknown): boolean {
  if (!pattern || typeof pattern !== 'object' || Array.isArray(pattern)) {
    return false
  }
  for (const key of Object.keys(pattern)) {
    if (!URL_PATTERN_COMPONENTS.includes(key as typeof URL_PATTERN_COMPONENTS[number])) {
      return false
    }
    if (typeof (pattern as Record<string, unknown>)[key] !== 'string') {
      return false
    }
  }
  return createUrlPattern(pattern as UrlPattern) !== null
}
