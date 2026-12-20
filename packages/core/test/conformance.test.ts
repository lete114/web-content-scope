import type { RuleList, ScopeSelection } from '../src/types'
import validationSuite from '../../../conformance/01-validation.json'
import urlMatchingSuite from '../../../conformance/02-url-matching.json'
import contextSuite from '../../../conformance/03-context.json'
import locatorsSuite from '../../../conformance/04-locators.json'
import statusSuite from '../../../conformance/05-status.json'
import selectionSuite from '../../../conformance/06-selection.json'
import updateSuite from '../../../conformance/07-update-metadata.json'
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
  selection?: ScopeSelection
}

interface VectorExpect {
  rule_list_valid?: boolean
  update_metadata_valid?: boolean
  page_rule_results?: Array<{ page_rule_id: string, status: string, selected: boolean }>
  scope_results?: Array<{ scope_id: string, status: string, matched_node_count: number, winning_locator_ids?: string[] }>
  processing_scopes?: string[]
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
  selectionSuite,
  updateSuite,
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

function collectCodes(result: { diagnostics?: Array<{ code?: string }>, page_rule_results?: Array<{ diagnostics?: Array<{ code?: string }>, scopes?: Array<{ diagnostics?: Array<{ code?: string }> }> }> }): Set<string> {
  const codes = new Set<string>()
  const visit = (diags: Array<{ code?: string }> | undefined): void => {
    for (const item of diags ?? []) {
      if (item?.code) {
        codes.add(item.code)
      }
    }
  }
  visit(result.diagnostics)
  for (const pageRule of result.page_rule_results ?? []) {
    visit(pageRule.diagnostics)
    for (const scope of pageRule.scopes ?? []) {
      visit(scope.diagnostics)
    }
  }
  return codes
}

function compareObject(expected: Record<string, unknown>, actual: Record<string, unknown> | undefined, keys: string[]): string[] {
  const errors: string[] = []
  for (const key of keys) {
    if (!(key in expected)) {
      continue
    }
    const a = JSON.stringify(actual?.[key])
    const b = JSON.stringify(expected[key])
    if (a !== b) {
      errors.push(`${key}: expected ${b}, got ${a}`)
    }
  }
  return errors
}

function compareResult(vector: Vector, result: Record<string, any>): string[] {
  const errors: string[] = []
  const expect = vector.expect ?? {}

  if ('rule_list_valid' in expect && result.rule_list_valid !== expect.rule_list_valid) {
    errors.push(`rule_list_valid: expected ${expect.rule_list_valid}, got ${result.rule_list_valid}`)
  }
  if ('update_metadata_valid' in expect && result.update_metadata_valid !== expect.update_metadata_valid) {
    errors.push(`update_metadata_valid: expected ${expect.update_metadata_valid}, got ${result.update_metadata_valid}`)
  }

  if (Array.isArray(expect.page_rule_results)) {
    const actual = result.page_rule_results ?? []
    if (actual.length !== expect.page_rule_results.length) {
      errors.push(`page_rule_results length: expected ${expect.page_rule_results.length}, got ${actual.length}`)
    }
    else {
      for (let i = 0; i < expect.page_rule_results.length; i++) {
        errors.push(...compareObject(expect.page_rule_results[i] as unknown as Record<string, unknown>, actual[i], ['page_rule_id', 'status', 'selected']).map(error => `page_rule_results[${i}].${error}`))
      }
    }
  }

  if (Array.isArray(expect.scope_results)) {
    const actual: Array<Record<string, unknown>> = result.scope_results ?? []
    const byId = new Map(actual.map(item => [item.scope_id, item]))
    for (const exp of expect.scope_results) {
      const act = byId.get(exp.scope_id)
      if (!act) {
        errors.push(`scope_results missing scope_id ${exp.scope_id}`)
        continue
      }
      errors.push(...compareObject(exp as unknown as Record<string, unknown>, act, ['status', 'matched_node_count', 'winning_locator_ids']).map(error => `scope_results[${exp.scope_id}].${error}`))
    }
  }

  if (Array.isArray(expect.processing_scopes)) {
    const a = JSON.stringify(result.processing_scopes ?? [])
    const b = JSON.stringify(expect.processing_scopes)
    if (a !== b) {
      errors.push(`processing_scopes: expected ${b}, got ${a}`)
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
  if (input.rule_list && input.page) {
    const { document, contextAdapter } = buildFixture(input.page)
    return evaluatePage(input.rule_list, {
      url: input.page.url,
      document,
      selection: input.selection,
      contextAdapter,
    })
  }
  if (input.rule_list) {
    const res = validateRuleList(input.rule_list)
    return { rule_list_valid: res.valid, diagnostics: res.diagnostics }
  }
  if ('update_metadata' in input) {
    const res = validateUpdateMetadata(input.update_metadata)
    return { update_metadata_valid: res.valid, diagnostics: res.diagnostics }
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

  it('serializeEvaluationResult removes runtime-only elements_by_scope', () => {
    const ruleList: RuleList = {
      format: 'wcs/1.0-draft',
      meta: {
        id: 'org.example.rules',
        version: '1.0.0',
        title: 'Example Rule List',
      },
      rules: [
        {
          id: 'org.example.test',
          version: '1.0.0',
          pages: [
            {
              id: 'page',
              match: { url: { include: [{ pathname: '/*' }] } },
              contexts: [{ id: 'doc', type: 'document', parent: null }],
              scopes: [
                {
                  id: 'main',
                  semantics: ['main-content'],
                  required: true,
                  groups: [
                    {
                      id: 'g',
                      context: 'doc',
                      required: true,
                      locators: [{ id: 'l', type: 'css', value: 'main' }],
                    },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }
    const pageDocument = parseDocument('<!doctype html><html><body><main>Hello</main></body></html>')
    const result = evaluatePage(ruleList, { url: 'https://example.org/', document: pageDocument })
    expect(result.elements_by_scope).toBeInstanceOf(Map)

    const serialized = serializeEvaluationResult(result)
    expect('elements_by_scope' in serialized).toBe(false)
    expect(serialized.rule_list_valid).toBe(true)
    expect(serialized.rule_list_id).toBe('org.example.rules')
    expect(serialized.rule_list_version).toBe('1.0.0')
    expect(serialized.rule_set_id).toBe('org.example.test')
    expect(serialized.processing_scopes).toEqual(['main'])
    expect(serialized.scope_results[0]?.scope_id).toBe('main')
  })
})
