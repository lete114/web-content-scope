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
    rule_list_valid?: boolean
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
    const updateMetadata = vector.input?.update_metadata
    if (updateMetadata !== undefined && vector.expect?.update_metadata_valid !== false) {
      checkedUpdateMetadata++
      if (!validateUpdate(updateMetadata)) {
        errors.push(`${file}#${vector.id}: ${formatErrors(validateUpdate.errors)}`)
      }
    }
    if (ruleList === undefined || vector.expect?.rule_list_valid === false) {
      continue
    }
    checkedRuleLists++
    if (!validateRuleList(ruleList)) {
      errors.push(`${file}#${vector.id}: ${formatErrors(validateRuleList.errors)}`)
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
  rule_list_valid: true,
  rule_list_id: 'org.example.rules',
  rule_list_version: '1.0.0',
  rule_set_id: 'org.example.test',
  rule_set_version: '1.0.0',
  page_rule_results: [
    {
      rule_set_id: 'org.example.test',
      page_rule_id: 'page',
      status: 'matched',
      selected: true,
      scopes: [
        {
          scope_id: 'main',
          status: 'matched',
          matched_node_count: 1,
          winning_locator_ids: ['l'],
        },
      ],
    },
  ],
  scope_results: [
    {
      scope_id: 'main',
      status: 'matched',
      matched_node_count: 1,
      winning_locator_ids: ['l'],
    },
  ],
  processing_scopes: ['main'],
  diagnostics: [],
}
if (!validateResult(resultSample)) {
  errors.push(`result sample: ${formatErrors(validateResult.errors)}`)
}

const updateSample = {
  format: 'wcs-update/1.0',
  id: 'org.example.rules',
  version: '1.1.0',
  download_url: 'https://rules.example.org/latest.json',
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

console.log(`Schema validation passed: ${checkedRuleLists} conformance Rule Lists, ${checkedUpdateMetadata} update metadata vectors, specification example, result sample, update sample.`)
