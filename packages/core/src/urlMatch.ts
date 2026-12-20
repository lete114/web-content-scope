import type { PageRule, UrlPattern } from './types.js'
import { createUrlPattern } from './urlPattern.js'

const URL_COMPONENTS = ['protocol', 'username', 'password', 'hostname', 'port', 'pathname', 'search', 'hash'] as const

type UrlComponent = typeof URL_COMPONENTS[number]
export type PatternScore = number[][]

function compareRankArrays(a: number[], b: number[]): number {
  const length = Math.max(a.length, b.length)
  for (let i = 0; i < length; i++) {
    const av = a[i] ?? -1
    const bv = b[i] ?? -1
    if (av !== bv) {
      return av - bv
    }
  }
  return 0
}

function tokenRank(token: string): number {
  if (token.includes(':')) {
    return 1
  }
  if (token.includes('*')) {
    return 0
  }
  return 2
}

function componentRank(value: string | undefined, component: UrlComponent): number[] {
  if (value == null || value === '*') {
    return [0]
  }
  if (component === 'hostname') {
    return value.split('.').map(tokenRank)
  }
  if (component === 'pathname') {
    return value.split('/').map(tokenRank)
  }
  return [tokenRank(value)]
}

export function patternScore(pattern: UrlPattern): PatternScore {
  return URL_COMPONENTS.map(component => componentRank(pattern[component], component))
}

export function compareScore(a: PatternScore, b: PatternScore): number {
  for (let i = 0; i < URL_COMPONENTS.length; i++) {
    const comparison = compareRankArrays(a[i] ?? [], b[i] ?? [])
    if (comparison !== 0) {
      return comparison
    }
  }
  return 0
}

function urlPatternTest(pattern: UrlPattern, url: string): boolean {
  return createUrlPattern(pattern)?.test(url) ?? false
}

export function ruleSpecificity(rule: PageRule, url: string): PatternScore {
  const includes = rule.match?.url?.include ?? []
  let best: PatternScore | null = null
  for (const pattern of includes) {
    if (!urlPatternTest(pattern, url)) {
      continue
    }
    const score = patternScore(pattern)
    if (best == null || compareScore(score, best) > 0) {
      best = score
    }
  }
  return best ?? URL_COMPONENTS.map(() => [0])
}

export function ruleMatchesUrl(rule: PageRule, url: string): boolean {
  const includes = rule.match?.url?.include ?? []
  const excludes = rule.match?.url?.exclude ?? []
  return includes.some(pattern => urlPatternTest(pattern, url))
    && !excludes.some(pattern => urlPatternTest(pattern, url))
}
