import type { Match, UrlPattern } from './types.js'
import type { UrlPatternComponent } from './constants.js'
import { URL_PATTERN_COMPONENT, URL_PATTERN_COMPONENTS } from './constants.js'
import { createUrlPattern } from './urlPattern.js'

type UrlComponent = UrlPatternComponent
export type PatternScore = number[][]

const URL_COMPONENTS = URL_PATTERN_COMPONENTS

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
  if (component === URL_PATTERN_COMPONENT.hostname) {
    return value.split('.').map(tokenRank)
  }
  if (component === URL_PATTERN_COMPONENT.pathname) {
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

export function matchesUrl(match: Match, url: string): boolean {
  const included = match.include.some(pattern => urlPatternTest(pattern, url))
  if (!included) {
    return false
  }
  const excluded = (match.exclude ?? []).some(pattern => urlPatternTest(pattern, url))
  return !excluded
}

export function matchSpecificity(match: Match, url: string): PatternScore {
  let best: PatternScore | null = null
  for (const pattern of match.include) {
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

export interface MatchSelection {
  match?: Match
  index?: number
  conflict?: boolean
  superseded?: number[]
}

export function selectMatch(matches: Match[], url: string): MatchSelection {
  const candidates = matches
    .map((match, index) => ({ match, index, score: matchSpecificity(match, url) }))
    .filter(candidate => matchesUrl(candidate.match, url))

  if (candidates.length === 0) {
    return {}
  }

  candidates.sort((a, b) => compareScore(b.score, a.score))
  const [winner, runnerUp] = candidates
  if (runnerUp && compareScore(winner!.score, runnerUp.score) === 0) {
    return { conflict: true }
  }
  return {
    match: winner!.match,
    index: winner!.index,
    superseded: candidates.slice(1).map(candidate => candidate.index),
  }
}
