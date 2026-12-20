import type { PageRule, ScopeSelection, UrlPattern, RuleList } from '../src/index.ts'

export const SELECTION: ScopeSelection = {
  semantic: ['document-title', 'main-content', 'article'],
  overlap_policy: 'outermost',
}

function doc(ruleSetId: string, pageRule: PageRule): RuleList {
  return {
    format: 'wcs/1.0-draft',
    meta: {
      id: 'org.example.benchmarks',
      version: '1.0.0',
      title: 'WCS Benchmarks',
    },
    rules: [
      {
        id: ruleSetId,
        version: '1.0.0',
        pages: [pageRule],
      },
    ],
  }
}

function articleDoc(
  rule_set_id: string,
  match: UrlPattern,
  titleLocators: PageRule['scopes'][number]['groups'][number]['locators'],
  bodyLocators: PageRule['scopes'][number]['groups'][number]['locators'],
): RuleList {
  return doc(rule_set_id, {
    id: 'article-page',
    match: { url: { include: [match] } },
    contexts: [{ id: 'main-document', type: 'document', parent: null }],
    scopes: [
      {
        id: 'article-title',
        semantics: ['document-title'],
        parent: null,
        required: true,
        groups: [
          {
            id: 'title',
            context: 'main-document',
            required: true,
            locators: titleLocators,
            cardinality: { min: 1, max: 1 },
          },
        ],
      },
      {
        id: 'article',
        semantics: ['article', 'main-content'],
        parent: null,
        required: true,
        groups: [
          {
            id: 'body',
            context: 'main-document',
            required: true,
            locators: bodyLocators,
          },
        ],
      },
    ],
  })
}

export interface Scenario {
  name: string
  url: string
  waitFor: string
  rule: RuleList
}

export const SCENARIOS: Scenario[] = [
  {
    name: 'wikipedia-medium',
    url: 'https://en.wikipedia.org/wiki/Web_browser',
    waitFor: '#firstHeading',
    rule: articleDoc(
      'org.wikimedia.wikipedia',
      { protocol: 'https', hostname: '*.wikipedia.org', pathname: '/wiki/*' },
      [
        { id: 'title-first-heading', type: 'css', value: '#firstHeading' },
        { id: 'title-mw-first-heading', type: 'css', value: 'h1.mw-first-heading' },
      ],
      [
        { id: 'body-parser-output', type: 'css', value: '#mw-content-text .mw-parser-output' },
        { id: 'body-content-text', type: 'css', value: '#mw-content-text' },
      ],
    ),
  },
  {
    name: 'wikipedia-large',
    url: 'https://en.wikipedia.org/wiki/United_States',
    waitFor: '#firstHeading',
    rule: articleDoc(
      'org.wikimedia.wikipedia',
      { protocol: 'https', hostname: '*.wikipedia.org', pathname: '/wiki/*' },
      [
        { id: 'title-first-heading', type: 'css', value: '#firstHeading' },
        { id: 'title-mw-first-heading', type: 'css', value: 'h1.mw-first-heading' },
      ],
      [
        { id: 'body-parser-output', type: 'css', value: '#mw-content-text .mw-parser-output' },
        { id: 'body-content-text', type: 'css', value: '#mw-content-text' },
      ],
    ),
  },
  {
    name: 'wikipedia-zh',
    url: 'https://zh.wikipedia.org/wiki/网页浏览器',
    waitFor: '#firstHeading',
    rule: articleDoc(
      'org.wikimedia.wikipedia',
      { protocol: 'https', hostname: '*.wikipedia.org', pathname: '/wiki/*' },
      [
        { id: 'title-first-heading', type: 'css', value: '#firstHeading' },
        { id: 'title-mw-first-heading', type: 'css', value: 'h1.mw-first-heading' },
      ],
      [
        { id: 'body-parser-output', type: 'css', value: '#mw-content-text .mw-parser-output' },
        { id: 'body-content-text', type: 'css', value: '#mw-content-text' },
      ],
    ),
  },
  {
    name: 'mdn-document',
    url: 'https://developer.mozilla.org/en-US/docs/Web/API/Document',
    waitFor: 'h1',
    rule: articleDoc(
      'org.mozilla.mdn',
      { protocol: 'https', hostname: 'developer.mozilla.org', pathname: '/en-US/docs/*' },
      [{ id: 'title-h1', type: 'css', value: 'h1' }],
      [{ id: 'body-main-content', type: 'css', value: 'main#content' }],
    ),
  },
  {
    name: 'github-readme',
    url: 'https://github.com/lete114/chrome-translate',
    waitFor: 'article.markdown-body',
    rule: articleDoc(
      'com.github.readme',
      { protocol: 'https', hostname: 'github.com', pathname: '/:owner/:repo' },
      [{ id: 'title-h1', type: 'css', value: 'h1' }],
      [{ id: 'body-markdown', type: 'css', value: 'article.markdown-body' }],
    ),
  },
]

export function createStressRule(): RuleList {
  return doc('org.example.stress', {
    id: 'stress-page',
    match: { url: { include: [{ pathname: '/*' }] } },
    contexts: [{ id: 'main-document', type: 'document', parent: null }],
    scopes: [
      {
        id: 'stress-text',
        semantics: ['main-content'],
        parent: null,
        required: false,
        groups: [
          {
            id: 'text-scan',
            context: 'main-document',
            required: true,
            locators: [
              { id: 'text-scan-locator', type: 'text', value: 'the', options: { mode: 'contains', caseSensitive: false } },
            ],
          },
        ],
      },
      {
        id: 'stress-role',
        semantics: ['article'],
        parent: null,
        required: false,
        groups: [
          {
            id: 'role-scan',
            context: 'main-document',
            required: true,
            locators: [
              { id: 'role-scan-locator', type: 'role', value: 'heading' },
            ],
          },
        ],
      },
      {
        id: 'stress-attribute',
        semantics: ['comments'],
        parent: null,
        required: false,
        groups: [
          {
            id: 'attribute-scan',
            context: 'main-document',
            required: true,
            locators: [
              { id: 'attribute-scan-locator', type: 'attribute', value: { name: 'class', operator: 'exists' } },
            ],
          },
        ],
      },
    ],
  })
}
