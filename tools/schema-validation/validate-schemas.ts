import type { AnySchema, ErrorObject } from 'ajv'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import Ajv2020 from 'ajv/dist/2020.js'
import addFormats from 'ajv-formats'

const here = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(here, '../..')
const schemaDir = path.join(repoRoot, 'schema')
const conformanceDir = path.join(repoRoot, 'conformance')

interface Vector {
  id: string
  input?: {
    rule_list?: unknown
    update_metadata?: unknown
  }
  expect?: {
    valid?: boolean
    update_metadata_valid?: boolean
  }
}

interface Suite {
  vectors: Vector[]
}

function readJson(file: string): unknown {
  return JSON.parse(fs.readFileSync(file, 'utf8')) as unknown
}

function formatErrors(errors: ErrorObject[] | null | undefined): string {
  return (errors ?? [])
    .map(error => `${error.instancePath || '/'} ${error.message ?? 'validation failed'}`)
    .join('; ')
}

const ajv = new Ajv2020({ allErrors: true, strict: false })
addFormats(ajv)

const validateRuleList = ajv.compile(readJson(path.join(schemaDir, 'wcs.schema.json')) as AnySchema)
const validateResult = ajv.compile(readJson(path.join(schemaDir, 'wcs-result.schema.json')) as AnySchema)
const validateUpdate = ajv.compile(readJson(path.join(schemaDir, 'wcs-update.schema.json')) as AnySchema)

const errors: string[] = []
let checkedRuleLists = 0
let checkedUpdateMetadata = 0

const conformanceFiles = fs.readdirSync(conformanceDir)
  .filter(file => /^\d{2}-.*\.json$/.test(file))
  .sort()

for (const file of conformanceFiles) {
  const suite = readJson(path.join(conformanceDir, file)) as Suite
  for (const vector of suite.vectors) {
    const ruleList = vector.input?.rule_list
    if (ruleList !== undefined && vector.expect?.valid !== false) {
      checkedRuleLists++
      if (!validateRuleList(ruleList)) {
        errors.push(`${file}#${vector.id}: ${formatErrors(validateRuleList.errors)}`)
      }
    }
    const updateMetadata = vector.input?.update_metadata
    if (updateMetadata !== undefined && vector.expect?.update_metadata_valid !== false) {
      checkedUpdateMetadata++
      if (!validateUpdate(updateMetadata)) {
        errors.push(`${file}#${vector.id}: ${formatErrors(validateUpdate.errors)}`)
      }
    }
  }
}

// Validate the complete example embedded in the specification.
const spec = fs.readFileSync(path.join(repoRoot, 'spec/WCS-1.0.md'), 'utf8')
const exampleMatch = spec.match(/## Appendix A\. Complete Example\n\n```json\n([\s\S]*?)\n```/)
if (!exampleMatch) {
  errors.push('spec/WCS-1.0.md: Appendix A example not found')
}
else {
  const example = JSON.parse(exampleMatch[1]!) as unknown
  if (!validateRuleList(example)) {
    errors.push(`spec Appendix A: ${formatErrors(validateRuleList.errors)}`)
  }
}

const resultSample = {
  valid: true,
  id: 'org.example.rules',
  version: '1.0.0',
  match_id: 'wikipedia',
  results: [
    {
      name: 'article-title',
      status: 'matched',
      matched_count: 1,
      matched_locator: 'first-heading',
      diagnostics: [],
    },
  ],
  diagnostics: [],
}
if (!validateResult(resultSample)) {
  errors.push(`result sample: ${formatErrors(validateResult.errors)}`)
}

const excludeResultSample = {
  valid: true,
  id: 'org.example.rules',
  version: '1.0.0',
  match_id: 'example',
  results: [
    {
      name: 'sidebar',
      type: 'exclude',
      status: 'matched',
      matched_count: 1,
      matched_locator: 'aside.sidebar',
      diagnostics: [],
    },
  ],
  diagnostics: [],
}
if (!validateResult(excludeResultSample)) {
  errors.push(`exclude result sample: ${formatErrors(validateResult.errors)}`)
}

const schemaMeta = { id: 'org.example.rules', version: '1.0.0' }
const schemaMatch = { id: 'example', include: [{ hostname: 'example.org' }] }
const schemaRuleList = (rules: unknown[]) => ({
  format: 'wcs/1.0-draft',
  meta: schemaMeta,
  matches: [schemaMatch],
  rules,
})
const invalidRuleLists = [
  {
    label: 'exclude rule with semantics',
    ruleList: schemaRuleList([
      { name: 'sidebar', type: 'exclude', match: 'example', semantics: ['sidebar'], locators: [{ type: 'css', value: 'aside' }] },
    ]),
  },
  {
    label: 'exclude rule with rule.exclude',
    ruleList: schemaRuleList([
      { name: 'sidebar', type: 'exclude', match: 'example', locators: [{ type: 'css', value: 'aside' }], exclude: [{ type: 'css', value: '.ad' }] },
    ]),
  },
  {
    label: 'invalid rule type',
    ruleList: schemaRuleList([
      { name: 'main', type: 'include', match: 'example', semantics: ['article'], locators: [{ type: 'css', value: 'main' }] },
    ]),
  },
  {
    label: 'match rule missing semantics',
    ruleList: schemaRuleList([
      { name: 'main', type: 'match', match: 'example', locators: [{ type: 'css', value: 'main' }] },
    ]),
  },
]
for (const { label, ruleList } of invalidRuleLists) {
  if (validateRuleList(ruleList)) {
    errors.push(`negative schema check failed (${label}): expected validation to fail`)
  }
}

const updateSample = {
  format: 'wcs-update/1.0',
  meta: {
    id: 'org.example.rules',
    version: '1.1.0',
    title: 'Example Rule List',
    description: 'Rules for example sites',
    update_url: 'https://rules.example.org/update.json',
    download_url: 'https://rules.example.org/latest.json',
  },
  sha256: '0'.repeat(64),
}
if (!validateUpdate(updateSample)) {
  errors.push(`update sample: ${formatErrors(validateUpdate.errors)}`)
}

if (errors.length > 0) {
  console.error('Schema validation failed:')
  for (const error of errors) {
    console.error(`- ${error}`)
  }
  process.exit(1)
}

console.log(`Schema validation passed: ${checkedRuleLists} conformance Rule Lists, ${checkedUpdateMetadata} update metadata vectors, specification example, result sample, exclude result sample, ${invalidRuleLists.length} negative Rule List checks, update sample.`)
