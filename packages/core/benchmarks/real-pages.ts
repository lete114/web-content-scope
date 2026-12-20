import type { Page } from 'playwright'
import type { EvaluationResult, ScopeSelection, RuleList } from '../src/index.ts'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'
import { createStressRule, SCENARIOS, SELECTION } from './rules.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.resolve(here, '..')
const bundleDir = path.join(packageRoot, 'node_modules/.tmp/wcs-bench-bundle')
const bundlePath = path.join(bundleDir, 'wcs-core.iife.js')

interface ScenarioResult {
  scope_id: string
  status: string
  matched_node_count: number
  winning_locator_ids: string[]
}

interface ProcessingResult {
  scope_id: string
  nodeCount: number
  sample: Array<{ tag: string, id: string, className: string, text: string }>
}

interface MeasureResult {
  times: number[]
  elementCount: number
  rule_list_valid: boolean
  page_rule_results: Array<{ page_rule_id: string, status: string, selected: boolean }>
  scope_results: ScenarioResult[]
  processing: ProcessingResult[]
  diagnostics: string[]
}

interface MeasureInput {
  rule: RuleList
  selection: ScopeSelection
  iterations: number
}

async function bundleCore(): Promise<void> {
  await build({
    root: packageRoot,
    configFile: false,
    logLevel: 'error',
    build: {
      outDir: bundleDir,
      emptyOutDir: true,
      lib: {
        entry: path.join(packageRoot, 'src/index.ts'),
        formats: ['iife'],
        name: 'WCSCore',
        fileName: () => 'wcs-core.iife.js',
      },
      minify: false,
    },
  })
}

function round(value: number): number {
  return Math.round(value * 100) / 100
}

function summarize(times: number[]) {
  const sorted = [...times].sort((a, b) => a - b)
  const sum = sorted.reduce((acc, value) => acc + value, 0)
  const percentile = (p: number): number => sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * p))] ?? 0
  return {
    iterations: sorted.length,
    minMs: round(sorted[0] ?? 0),
    medianMs: round(percentile(0.5)),
    p95Ms: round(percentile(0.95)),
    maxMs: round(sorted[sorted.length - 1] ?? 0),
    meanMs: round(sum / Math.max(1, sorted.length)),
  }
}

async function measureOnPage(page: Page, { rule, selection, iterations }: MeasureInput): Promise<MeasureResult> {
  return page.evaluate(({ rule, selection, iterations }) => {
    const W = (window as unknown as { WCSCore?: typeof import('../src/index.ts') }).WCSCore
    if (!W) {
      throw new Error('WCSCore global is missing')
    }
    const run = () => W.evaluatePage(rule, {
      url: location.href,
      document,
      selection,
    })

    for (let i = 0; i < 3; i++) {
      run()
    }
    const times: number[] = []
    let lastResult: EvaluationResult | undefined
    for (let i = 0; i < iterations; i++) {
      const start = performance.now()
      lastResult = run()
      times.push(performance.now() - start)
    }

    const result = lastResult!
    const scope_results = result.scope_results.map(item => ({
      scope_id: item.scope_id,
      status: item.status,
      matched_node_count: item.matched_node_count,
      winning_locator_ids: item.winning_locator_ids ?? [],
    }))
    const processing = result.processing_scopes.map((scope_id) => {
      const elements = result.elements_by_scope.get(scope_id) ?? []
      return {
        scope_id,
        nodeCount: elements.length,
        sample: elements.slice(0, 3).map(element => ({
          tag: element.tagName.toLowerCase(),
          id: element.id,
          className: String(element.className).slice(0, 80),
          text: (element.textContent ?? '').trim().slice(0, 60),
        })),
      }
    })

    return {
      times,
      elementCount: document.querySelectorAll('*').length,
      rule_list_valid: result.rule_list_valid,
      page_rule_results: result.page_rule_results.map(item => ({
        page_rule_id: item.page_rule_id,
        status: item.status,
        selected: item.selected,
      })),
      scope_results,
      processing,
      diagnostics: result.diagnostics.map(item => item.code),
    }
  }, { rule, selection, iterations })
}

async function main(): Promise<void> {
  await bundleCore()
  const bundleSource = fs.readFileSync(bundlePath, 'utf8')
  const browser = await chromium.launch({ channel: 'chrome', headless: true })
  const stressRule = createStressRule()
  const results: unknown[] = []
  const thresholds = {
    normalMedianMs: Number(process.env.WCS_BENCH_NORMAL_MS ?? 10),
    stressMedianMs: Number(process.env.WCS_BENCH_STRESS_MS ?? 100),
  }
  let thresholdFailed = false

  for (const scenario of SCENARIOS) {
    const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 900 } })
    const page = await context.newPage()
    try {
      const response = await page.goto(scenario.url, { waitUntil: 'domcontentloaded', timeout: 30000 })
      await page.waitForLoadState('load', { timeout: 30000 }).catch(() => {})
      if (scenario.waitFor) {
        await page.waitForSelector(scenario.waitFor, { timeout: 15000 }).catch(() => {})
      }
      await page.addScriptTag({ content: bundleSource })

      const normal = await measureOnPage(page, {
        rule: scenario.rule,
        selection: SELECTION,
        iterations: 20,
      })
      const stress = await measureOnPage(page, {
        rule: stressRule,
        selection: { semantic: ['main-content', 'article', 'comments'], overlap_policy: 'per-scope' },
        iterations: 5,
      })

      const record = {
        scenario: scenario.name,
        url: scenario.url,
        httpStatus: response?.status() ?? null,
        title: await page.title(),
        elementCount: normal.elementCount,
        normal: {
          timing: summarize(normal.times),
          rule_list_valid: normal.rule_list_valid,
          page_rule_results: normal.page_rule_results,
          scope_results: normal.scope_results,
          processing: normal.processing,
          diagnostics: normal.diagnostics,
        },
        stress: {
          timing: summarize(stress.times),
          scope_results: stress.scope_results,
          diagnostics: stress.diagnostics,
        },
      }
      results.push(record)

      console.log(`\n=== ${scenario.name} (${record.httpStatus}) ===`)
      console.log(`url: ${scenario.url}`)
      console.log(`elements: ${record.elementCount}`)
      console.log(`normal: median ${record.normal.timing.medianMs}ms, p95 ${record.normal.timing.p95Ms}ms, max ${record.normal.timing.maxMs}ms`)
      console.log(`normal statuses: ${record.normal.scope_results.map(item => `${item.scope_id}:${item.status}(${item.matched_node_count})`).join(', ')}`)
      console.log(`normal selected: ${record.normal.processing.map(item => `${item.scope_id}:${item.nodeCount}`).join(', ')}`)
      console.log(`stress: median ${record.stress.timing.medianMs}ms, p95 ${record.stress.timing.p95Ms}ms, max ${record.stress.timing.maxMs}ms`)
      console.log(`stress statuses: ${record.stress.scope_results.map(item => `${item.scope_id}:${item.status}(${item.matched_node_count})`).join(', ')}`)
      if (record.normal.diagnostics.length > 0) {
        console.log(`normal diagnostics: ${record.normal.diagnostics.join(', ')}`)
      }
      if (record.normal.timing.medianMs > thresholds.normalMedianMs) {
        thresholdFailed = true
        console.log(`THRESHOLD FAILED: normal median ${record.normal.timing.medianMs}ms > ${thresholds.normalMedianMs}ms`)
      }
      if (record.stress.timing.medianMs > thresholds.stressMedianMs) {
        thresholdFailed = true
        console.log(`THRESHOLD FAILED: stress median ${record.stress.timing.medianMs}ms > ${thresholds.stressMedianMs}ms`)
      }
      const selectedAllMatched = record.normal.scope_results.every(item => item.status === 'matched')
      if (!record.normal.rule_list_valid || !selectedAllMatched || record.normal.diagnostics.length > 0) {
        thresholdFailed = true
        console.log('CORRECTNESS FAILED: expected rule_list_valid and all normal scopes matched with no diagnostics')
      }
    }
    catch (error) {
      console.log(`\n=== ${scenario.name} FAILED ===`)
      console.log(error instanceof Error ? error.message : String(error))
      results.push({ scenario: scenario.name, url: scenario.url, error: error instanceof Error ? error.message : String(error) })
    }
    finally {
      await context.close()
    }
  }

  await browser.close()
  fs.rmSync(bundleDir, { recursive: true, force: true })

  const outPath = path.join(here, 'last-results.json')
  fs.writeFileSync(outPath, `${JSON.stringify({ thresholds, results }, null, 2)}\n`)
  console.log(`\nResults written to ${outPath}`)
  if (thresholdFailed) {
    process.exitCode = 1
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
