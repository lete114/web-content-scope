import type { Page } from 'playwright'
import type { EvaluationResult, RuleList } from '../src/index.ts'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright'
import { build } from 'vite'
import { createStressRule, SCENARIOS } from './rules.ts'

const here = path.dirname(fileURLToPath(import.meta.url))
const packageRoot = path.resolve(here, '..')
const bundleDir = path.join(packageRoot, 'node_modules/.tmp/wcs-bench-bundle')
const bundlePath = path.join(bundleDir, 'wcs-core.iife.js')

interface ScenarioResult {
  name: string
  status: string
  matched_count: number
  matched_locator?: string
}

interface MeasureResult {
  times: number[]
  elementCount: number
  valid: boolean
  match_id?: string
  results: ScenarioResult[]
  diagnostics: string[]
}

interface MeasureInput {
  rule: RuleList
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
        name: 'WcsCore',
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

async function measureOnPage(page: Page, { rule, iterations }: MeasureInput): Promise<MeasureResult> {
  return page.evaluate(({ rule, iterations }) => {
    const W = (window as unknown as { WcsCore?: typeof import('../src/index.ts') }).WcsCore
    if (!W) {
      throw new Error('WcsCore global is missing')
    }
    const run = () => W.evaluatePage(rule, {
      url: location.href,
      document,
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
    const results = result.results.map(item => ({
      name: item.name,
      status: item.status,
      matched_count: item.matched_count,
      ...(item.matched_locator !== undefined ? { matched_locator: item.matched_locator } : {}),
    }))
    return {
      times,
      elementCount: document.querySelectorAll('*').length,
      valid: result.valid,
      ...(result.match_id !== undefined ? { match_id: result.match_id } : {}),
      results,
      diagnostics: result.diagnostics.map(item => item.code),
    }
  }, { rule, iterations })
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

      const normal = await measureOnPage(page, { rule: scenario.rule, iterations: 20 })
      const stress = await measureOnPage(page, { rule: stressRule, iterations: 5 })

      const record = {
        scenario: scenario.name,
        url: scenario.url,
        httpStatus: response?.status() ?? null,
        title: await page.title(),
        elementCount: normal.elementCount,
        normal: {
          timing: summarize(normal.times),
          valid: normal.valid,
          match_id: normal.match_id,
          results: normal.results,
          diagnostics: normal.diagnostics,
        },
        stress: {
          timing: summarize(stress.times),
          results: stress.results,
          diagnostics: stress.diagnostics,
        },
      }
      results.push(record)

      console.log(`\n=== ${scenario.name} (${record.httpStatus}) ===`)
      console.log(`url: ${scenario.url}`)
      console.log(`elements: ${record.elementCount}`)
      console.log(`normal: median ${record.normal.timing.medianMs}ms, p95 ${record.normal.timing.p95Ms}ms, max ${record.normal.timing.maxMs}ms`)
      console.log(`normal results: ${record.normal.results.map(item => `${item.name}:${item.status}(${item.matched_count})`).join(', ')}`)
      console.log(`stress: median ${record.stress.timing.medianMs}ms, p95 ${record.stress.timing.p95Ms}ms, max ${record.stress.timing.maxMs}ms`)
      console.log(`stress results: ${record.stress.results.map(item => `${item.name}:${item.status}(${item.matched_count})`).join(', ')}`)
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
      const allMatched = record.normal.results.length > 0 && record.normal.results.every(item => item.status === 'matched')
      if (!record.normal.valid || !record.normal.match_id || !allMatched || record.normal.diagnostics.length > 0) {
        thresholdFailed = true
        console.log('CORRECTNESS FAILED: expected valid document, match_id, and all normal rules matched with no diagnostics')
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
