import type { RuleList } from '../src/types'
import validationSuite from '../../../conformance/01-validation.json'
import urlMatchingSuite from '../../../conformance/02-url-matching.json'
import contextSuite from '../../../conformance/03-context.json'
import locatorsSuite from '../../../conformance/04-locators.json'
import statusSuite from '../../../conformance/05-status.json'
import updateSuite from '../../../conformance/06-update-metadata.json'
import ruleTypeSuite from '../../../conformance/07-rule-type.json'
import { describe, expect, it } from 'vitest'
import {
  evaluatePage,
  serializeEvaluationResult,
  validateRuleList,
  validateUpdateMetadata,
} from '../src/index'

interface PageFixture {
  url: string
  document: string
  shadowRoots?: Record<string, string | { html: string, closed?: boolean }>
  frames?: Record<string, { url?: string, document: string, accessible?: boolean, shadowRoots?: Record<string, string | { html: string, closed?: boolean }> }>
}

interface VectorInput {
  rule_list?: RuleList
  update_metadata?: unknown
  page?: PageFixture
}

interface VectorExpect {
  valid?: boolean
  update_metadata_valid?: boolean
  match_id?: string | null
  results?: Array<{
    name: string
    type?: string | null
    status: string
    matched_count: number
    matched_locator?: string
  }>
  elements_counts?: Record<string, number>
  excluded_counts?: Record<string, number>
  diagnostics?: { contains?: string[], excludes?: string[] }
}

interface Vector {
  id: string
  title: string
  input: VectorInput
  expect: VectorExpect
}

interface Suite {
  format: string
  suite: string
  vectors: Vector[]
}

const suites = [
  validationSuite,
  urlMatchingSuite,
  contextSuite,
  locatorsSuite,
  statusSuite,
  updateSuite,
  ruleTypeSuite,
] as unknown as Suite[]

function attachShadowFixtures(document: Document, shadowRoots: PageFixture['shadowRoots'], shadowInfo: Map<Element, { closed: boolean, root: ShadowRoot | null }>): void {
  if (!shadowRoots) {
    return
  }
  for (const [hostId, spec] of Object.entries(shadowRoots)) {
    const host = document.querySelector(`[data-wcs-test-id="${hostId}"]`)
    if (!host) {
      continue
    }
    const html = typeof spec === 'string' ? spec : spec.html
    const closed = typeof spec === 'object' && spec.closed === true
    const shadowRoot = host.attachShadow({ mode: closed ? 'closed' : 'open' })
    shadowRoot.innerHTML = html
    shadowInfo.set(host, { closed, root: closed ? null : shadowRoot })
  }
}

function parseDocument(html: string): Document {
  return new DOMParser().parseFromString(html, 'text/html')
}

function buildFixture(pageFixture: PageFixture) {
  const document = parseDocument(pageFixture.document)
  const shadowInfo = new Map<Element, { closed: boolean, root: ShadowRoot | null }>()
  attachShadowFixtures(document, pageFixture.shadowRoots, shadowInfo)

  const frameInfo = new Map<Element, { accessible: boolean, document?: Document }>()
  if (pageFixture.frames) {
    for (const [frameId, fixture] of Object.entries(pageFixture.frames)) {
      const iframe = document.querySelector(`[data-wcs-test-id="${frameId}"]`)
      if (!iframe) {
        continue
      }
      if (fixture.accessible === false) {
        frameInfo.set(iframe, { accessible: false })
        continue
      }
      const frameDocument = parseDocument(fixture.document)
      attachShadowFixtures(frameDocument, fixture.shadowRoots, shadowInfo)
      frameInfo.set(iframe, { accessible: true, document: frameDocument })
    }
  }

  const contextAdapter = {
    resolveShadow(host: Element) {
      const info = shadowInfo.get(host)
      if (!info) {
        return { status: 'pending' as const }
      }
      if (info.closed) {
        return { status: 'unavailable' as const }
      }
      return { status: 'resolved' as const, root: info.root ?? undefined }
    },
    resolveFrame(host: Element) {
      const info = frameInfo.get(host)
      if (!info) {
        return { status: 'pending' as const }
      }
      if (!info.accessible) {
        return { status: 'unavailable' as const }
      }
      return { status: 'resolved' as const, document: info.document }
    },
  }

  return { document, contextAdapter }
}

function collectCodes(result: {
  diagnostics?: Array<{ code?: string }>
  results?: Array<{ diagnostics?: Array<{ code?: string }> }>
}): Set<string> {
  const codes = new Set<string>()
  const visit = (diags: Array<{ code?: string }> | undefined): void => {
    for (const item of diags ?? []) {
      if (item?.code) {
        codes.add(item.code)
      }
    }
  }
  visit(result.diagnostics)
  for (const rule of result.results ?? []) {
    visit(rule.diagnostics)
  }
  return codes
}

function compareResult(vector: Vector, result: Record<string, any>): string[] {
  const errors: string[] = []
  const expect = vector.expect ?? {}

  if ('valid' in expect && result.valid !== expect.valid) {
    errors.push(`valid: expected ${expect.valid}, got ${result.valid}`)
  }
  if ('update_metadata_valid' in expect && result.update_metadata_valid !== expect.update_metadata_valid) {
    errors.push(`update_metadata_valid: expected ${expect.update_metadata_valid}, got ${result.update_metadata_valid}`)
  }
  if ('match_id' in expect) {
    const actual = result.match_id ?? null
    if (actual !== expect.match_id) {
      errors.push(`match_id: expected ${expect.match_id}, got ${actual}`)
    }
  }
  if (Array.isArray(expect.results)) {
    const actual: Array<Record<string, any>> = result.results ?? []
    if (actual.length !== expect.results.length) {
      errors.push(`results length: expected ${expect.results.length}, got ${actual.length}`)
    }
    else {
      for (let i = 0; i < expect.results.length; i++) {
        const exp = expect.results[i]!
        const act = actual[i]!
        if (act.name !== exp.name) {
          errors.push(`results[${i}].name: expected ${exp.name}, got ${act.name}`)
        }
        if ('type' in exp) {
          const actualType = act.type ?? null
          if (actualType !== exp.type) {
            errors.push(`results[${i}].type: expected ${exp.type}, got ${actualType}`)
          }
        }
        if (act.status !== exp.status) {
          errors.push(`results[${i}].status: expected ${exp.status}, got ${act.status}`)
        }
        if (act.matched_count !== exp.matched_count) {
          errors.push(`results[${i}].matched_count: expected ${exp.matched_count}, got ${act.matched_count}`)
        }
        if ('matched_locator' in exp && act.matched_locator !== exp.matched_locator) {
          errors.push(`results[${i}].matched_locator: expected ${exp.matched_locator}, got ${act.matched_locator}`)
        }
      }
    }
  }
  if (expect.elements_counts) {
    const elements: Map<string, Element[]> = result.elements_by_rule ?? new Map()
    for (const [name, expectedCount] of Object.entries(expect.elements_counts)) {
      const actualCount = elements.get(name)?.length ?? 0
      if (actualCount !== expectedCount) {
        errors.push(`elements_counts[${name}]: expected ${expectedCount}, got ${actualCount}`)
      }
    }
  }
  if (expect.excluded_counts) {
    const excluded: Map<string, Element[]> = result.excluded_by_rule ?? new Map()
    for (const [name, expectedCount] of Object.entries(expect.excluded_counts)) {
      const actualCount = excluded.get(name)?.length ?? 0
      if (actualCount !== expectedCount) {
        errors.push(`excluded_counts[${name}]: expected ${expectedCount}, got ${actualCount}`)
      }
    }
  }
  if (expect.diagnostics) {
    const codes = collectCodes(result)
    for (const code of expect.diagnostics.contains ?? []) {
      if (!codes.has(code)) {
        errors.push(`diagnostics missing code ${code} (got: ${[...codes].join(', ') || 'none'})`)
      }
    }
    for (const code of expect.diagnostics.excludes ?? []) {
      if (codes.has(code)) {
        errors.push(`diagnostics unexpectedly contains code ${code}`)
      }
    }
  }

  return errors
}

async function runVector(vector: Vector): Promise<Record<string, any>> {
  const input = vector.input ?? {}
  if ('update_metadata' in input) {
    const res = validateUpdateMetadata(input.update_metadata)
    return { update_metadata_valid: res.valid, diagnostics: res.diagnostics }
  }
  if (input.rule_list && input.page) {
    const { document, contextAdapter } = buildFixture(input.page)
    return evaluatePage(input.rule_list, {
      url: input.page.url,
      document,
      contextAdapter,
    })
  }
  if (input.rule_list) {
    const res = validateRuleList(input.rule_list)
    return { valid: res.valid, diagnostics: res.diagnostics }
  }
  return { diagnostics: [{ code: 'invalid-vector', severity: 'error' }] }
}

describe('wcs core conformance', () => {
  for (const suite of suites) {
    describe(suite.suite, () => {
      for (const vector of suite.vectors) {
        it(`${vector.id}: ${vector.title}`, async () => {
          const result = await runVector(vector)
          expect(compareResult(vector, result)).toEqual([])
        })
      }
    })
  }

  it('serializeEvaluationResult removes runtime-only elements_by_rule', () => {
    const ruleList: RuleList = {
      format: 'wcs/1.0-draft',
      meta: {
        id: 'org.example.rules',
        version: '1.0.0',
        title: 'Example Rule List',
      },
      matches: [
        {
          id: 'example',
          include: [{ protocol: 'https', hostname: 'example.org', pathname: '/*' }],
        },
      ],
      rules: [
        {
          name: 'main',
          match: 'example',
          semantics: ['main-content'],
          locators: [{ name: 'main-css', type: 'css', value: 'main' }],
        },
      ],
    }
    const pageDocument = parseDocument('<!doctype html><html><body><main>Hello</main></body></html>')
    const result = evaluatePage(ruleList, { url: 'https://example.org/', document: pageDocument })
    expect(result.valid).toBe(true)
    expect(result.match_id).toBe('example')
    expect(result.elements_by_rule).toBeInstanceOf(Map)
    expect(result.elements_by_rule.get('main')).toEqual([pageDocument.querySelector('main')])
    expect(result.excluded_by_rule).toBeInstanceOf(Map)

    const serialized = serializeEvaluationResult(result)
    expect('elements_by_rule' in serialized).toBe(false)
    expect('excluded_by_rule' in serialized).toBe(false)
    expect(serialized.valid).toBe(true)
    expect(serialized.id).toBe('org.example.rules')
    expect(serialized.results[0]?.name).toBe('main')
    expect(serialized.results[0]?.status).toBe('matched')
    expect(serialized.results[0]?.matched_locator).toBe('main-css')
    expect('type' in (serialized.results[0] ?? {})).toBe(false)
  })

  it('serializeEvaluationResult preserves type only for exclude rules', () => {
    const ruleList: RuleList = {
      format: 'wcs/1.0-draft',
      meta: {
        id: 'org.example.rules',
        version: '1.0.0',
      },
      matches: [
        {
          id: 'example',
          include: [{ hostname: 'example.org' }],
        },
      ],
      rules: [
        {
          name: 'article',
          match: 'example',
          semantics: ['article'],
          locators: [{ type: 'css', value: 'article' }],
        },
        {
          name: 'sidebar',
          type: 'exclude',
          match: 'example',
          locators: [{ type: 'css', value: 'aside.sidebar' }],
        },
      ],
    }
    const pageDocument = parseDocument('<!doctype html><html><body><article>Hello</article><aside class="sidebar">Side</aside></body></html>')
    const result = evaluatePage(ruleList, { url: 'https://example.org/', document: pageDocument })
    const serialized = serializeEvaluationResult(result)
    expect(serialized.results[0]?.name).toBe('article')
    expect('type' in (serialized.results[0] ?? {})).toBe(false)
    expect(serialized.results[1]?.name).toBe('sidebar')
    expect(serialized.results[1]?.type).toBe('exclude')
    expect(result.elements_by_rule.get('sidebar')).toEqual([pageDocument.querySelector('aside.sidebar')])
    expect(result.excluded_by_rule.get('sidebar')).toEqual([])
  })
})
