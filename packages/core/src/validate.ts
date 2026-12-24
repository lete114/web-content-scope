import type { Diagnostic } from './types.js'
import type { ContextType, LocatorType, RuleType } from './constants.js'
import { CONTEXT_TYPE, DIAGNOSTIC_CODE, LOCATOR_TYPE, RULE_TYPE } from './constants.js'
import { diag } from './diagnostic.js'
import { ID_RE, validateMeta } from './meta.js'
import { isValidUrlPattern } from './urlPattern.js'

const KEBAB_RE = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const EXT_SEMANTIC_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+:[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/
const CORE_LOCATOR_TYPES = new Set<LocatorType>(Object.values(LOCATOR_TYPE))
const CORE_CONTEXT_TYPES = new Set<ContextType>(Object.values(CONTEXT_TYPE))
const CORE_RULE_TYPES = new Set<RuleType>(Object.values(RULE_TYPE))

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
}

/** Return true when `value` is a valid core short semantic name or namespaced extension semantic. */
export function isSemanticName(value: unknown): value is string {
  if (typeof value !== 'string') {
    return false
  }
  return KEBAB_RE.test(value) || EXT_SEMANTIC_RE.test(value)
}

function validateLocator(locator: unknown, path: string, diagnostics: Diagnostic[]): void {
  if (!isRecord(locator)) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidLocator, { path, message: 'Locator must be an object' }))
    return
  }
  const type = locator.type
  if (typeof type !== 'string' || !CORE_LOCATOR_TYPES.has(type as LocatorType)) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidLocator, { path: `${path}.type`, message: 'Locator type must be css or xpath' }))
  }
  if (typeof locator.value !== 'string' || locator.value.length === 0) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidLocator, { path: `${path}.value`, message: 'Locator value must be a non-empty string' }))
  }
  if (locator.name !== undefined && typeof locator.name !== 'string') {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidLocator, { path: `${path}.name`, message: 'Locator name must be a string' }))
  }
  if (locator.options !== undefined && !isRecord(locator.options)) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidLocator, { path: `${path}.options`, message: 'Locator options must be an object' }))
  }
}

function validateLocatorList(value: unknown, path: string, diagnostics: Diagnostic[]): void {
  if (!Array.isArray(value) || value.length === 0) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidLocator, { path, message: 'locators must be a non-empty array' }))
    return
  }
  value.forEach((locator, index) => validateLocator(locator, `${path}[${index}]`, diagnostics))
}

function validateContext(value: unknown, path: string, diagnostics: Diagnostic[]): void {
  if (value === undefined) {
    return
  }
  if (!Array.isArray(value) || value.length === 0) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidContext, { path, message: 'context must be a non-empty array' }))
    return
  }
  value.forEach((step, index) => {
    const stepPath = `${path}[${index}]`
    if (!isRecord(step)) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidContext, { path: stepPath, message: 'context step must be an object' }))
      return
    }
    if (typeof step.type !== 'string' || !CORE_CONTEXT_TYPES.has(step.type as ContextType)) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidContext, { path: `${stepPath}.type`, message: 'context type must be shadow or frame' }))
    }
    if (!Array.isArray(step.find) || step.find.length === 0) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidContext, { path: `${stepPath}.find`, message: 'context.find must be a non-empty array' }))
      return
    }
    step.find.forEach((locator, locatorIndex) => {
      validateLocator(locator, `${stepPath}.find[${locatorIndex}]`, diagnostics)
    })
  })
}

function validateMatches(matches: unknown, diagnostics: Diagnostic[]): Set<string> {
  const ids = new Set<string>()
  if (!Array.isArray(matches) || matches.length === 0) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: 'matches', message: 'matches must be a non-empty array' }))
    return ids
  }
  matches.forEach((match, index) => {
    const path = `matches[${index}]`
    if (!isRecord(match)) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path, message: 'match must be an object' }))
      return
    }
    if (typeof match.id !== 'string' || !ID_RE.test(match.id)) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.id`, message: 'match.id is invalid' }))
    }
    else {
      if (ids.has(match.id)) {
        diagnostics.push(diag(DIAGNOSTIC_CODE.duplicateId, { path: `${path}.id` }))
      }
      ids.add(match.id)
    }
    if (!Array.isArray(match.include) || match.include.length === 0) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.include`, message: 'match.include must be a non-empty array' }))
    }
    else {
      match.include.forEach((pattern, patternIndex) => {
        if (!isValidUrlPattern(pattern)) {
          diagnostics.push(diag(DIAGNOSTIC_CODE.invalidUrlPattern, { path: `${path}.include[${patternIndex}]` }))
        }
      })
    }
    if (match.exclude !== undefined) {
      if (!Array.isArray(match.exclude)) {
        diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.exclude`, message: 'match.exclude must be an array' }))
      }
      else {
        match.exclude.forEach((pattern, patternIndex) => {
          if (!isValidUrlPattern(pattern)) {
            diagnostics.push(diag(DIAGNOSTIC_CODE.invalidUrlPattern, { path: `${path}.exclude[${patternIndex}]` }))
          }
        })
      }
    }
  })
  return ids
}

function validateRules(rules: unknown, matchIds: Set<string>, diagnostics: Diagnostic[]): void {
  if (!Array.isArray(rules) || rules.length === 0) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: 'rules', message: 'rules must be a non-empty array' }))
    return
  }
  const namesByMatch = new Map<string, Set<string>>()
  rules.forEach((rule, index) => {
    const path = `rules[${index}]`
    if (!isRecord(rule)) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path, message: 'rule must be an object' }))
      return
    }
    if (typeof rule.name !== 'string' || rule.name.length === 0) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.name`, message: 'rule.name must be a non-empty string' }))
    }
    else if (typeof rule.match === 'string') {
      const names = namesByMatch.get(rule.match) ?? new Set<string>()
      if (names.has(rule.name)) {
        diagnostics.push(diag(DIAGNOSTIC_CODE.duplicateRuleName, { path: `${path}.name` }))
      }
      names.add(rule.name)
      namesByMatch.set(rule.match, names)
    }
    if (typeof rule.match !== 'string') {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.match`, message: 'rule.match must be a string' }))
    }
    else if (!matchIds.has(rule.match)) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.unresolvedReference, { path: `${path}.match`, message: `unknown match ${rule.match}` }))
    }
    if (rule.enabled !== undefined && typeof rule.enabled !== 'boolean') {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.enabled`, message: 'rule.enabled must be a boolean' }))
    }
    const typeIsValid = rule.type === undefined
      || (typeof rule.type === 'string' && CORE_RULE_TYPES.has(rule.type as RuleType))
    if (!typeIsValid) {
      diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.type`, message: 'rule.type must be match or exclude' }))
    }
    else if (rule.type === RULE_TYPE.exclude) {
      if (rule.semantics !== undefined) {
        diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.semantics`, message: 'semantics is not allowed on exclude rules' }))
      }
      if (rule.exclude !== undefined) {
        diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: `${path}.exclude`, message: 'exclude is not allowed on exclude rules' }))
      }
    }
    else {
      if (typeIsValid || rule.semantics !== undefined) {
        if (!Array.isArray(rule.semantics) || rule.semantics.length === 0) {
          diagnostics.push(diag(DIAGNOSTIC_CODE.invalidSemantic, { path: `${path}.semantics`, message: 'semantics must be a non-empty array' }))
        }
        else {
          rule.semantics.forEach((semantic, semanticIndex) => {
            if (!isSemanticName(semantic)) {
              diagnostics.push(diag(DIAGNOSTIC_CODE.invalidSemantic, { path: `${path}.semantics[${semanticIndex}]` }))
            }
          })
        }
      }
      if (rule.exclude !== undefined) {
        validateLocatorList(rule.exclude, `${path}.exclude`, diagnostics)
      }
    }
    validateLocatorList(rule.locators, `${path}.locators`, diagnostics)
    validateContext(rule.context, `${path}.context`, diagnostics)
  })
}

/**
 * Validate a RuleList's structure, metadata, matches and rules.
 * Returns `{ valid, diagnostics }`; never throws for invalid input.
 */
export function validateRuleList(ruleList: unknown): { valid: boolean, diagnostics: Diagnostic[] } {
  if (!isRecord(ruleList)) {
    return { valid: false, diagnostics: [diag(DIAGNOSTIC_CODE.invalidRuleList, { message: 'RuleList must be an object' })] }
  }
  const diagnostics: Diagnostic[] = []
  if (typeof ruleList.format !== 'string') {
    diagnostics.push(diag(DIAGNOSTIC_CODE.invalidRuleList, { path: 'format', message: 'format is required' }))
  }
  else if (!/^wcs\/1\./.test(ruleList.format)) {
    diagnostics.push(diag(DIAGNOSTIC_CODE.unsupportedVersion, { path: 'format' }))
  }
  diagnostics.push(...validateMeta(ruleList.meta, DIAGNOSTIC_CODE.invalidRuleList, 'meta'))
  const matchIds = validateMatches(ruleList.matches, diagnostics)
  validateRules(ruleList.rules, matchIds, diagnostics)
  return { valid: diagnostics.length === 0, diagnostics }
}
