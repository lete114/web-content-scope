import type { Locator, Match, Rule, RuleList, UrlPattern } from '../src/index.ts'

function doc(match: Match, rules: Rule[]): RuleList {
  return {
    format: 'wcs/1.0-draft',
    meta: {
      id: 'org.example.benchmarks',
      version: '1.0.0',
      title: 'WCS Benchmarks',
    },
    matches: [match],
    rules,
  }
}

function articleDoc(
  match: Match,
  titleLocators: Locator[],
  bodyLocators: Locator[],
): RuleList {
  const url = match.include[0] as UrlPattern
  return doc(
    { id: 'article-page', include: [url], ...(match.exclude ? { exclude: match.exclude } : {}) },
    [
      {
        name: 'article-title',
        match: 'article-page',
        semantics: ['document-title'],
        locators: titleLocators,
      },
      {
        name: 'article',
        match: 'article-page',
        semantics: ['article', 'main-content'],
        locators: bodyLocators,
      },
    ],
  )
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
      {
        id: 'article-page',
        include: [{ protocol: 'https', hostname: '*.wikipedia.org', pathname: '/wiki/*' }],
      },
      [
        { name: 'title-first-heading', type: 'css', value: '#firstHeading' },
        { name: 'title-mw-first-heading', type: 'css', value: 'h1.mw-first-heading' },
      ],
      [
        { name: 'body-parser-output', type: 'css', value: '#mw-content-text .mw-parser-output' },
        { name: 'body-content-text', type: 'css', value: '#mw-content-text' },
      ],
    ),
  },
  {
    name: 'wikipedia-large',
    url: 'https://en.wikipedia.org/wiki/United_States',
    waitFor: '#firstHeading',
    rule: articleDoc(
      {
        id: 'article-page',
        include: [{ protocol: 'https', hostname: '*.wikipedia.org', pathname: '/wiki/*' }],
      },
      [
        { name: 'title-first-heading', type: 'css', value: '#firstHeading' },
        { name: 'title-mw-first-heading', type: 'css', value: 'h1.mw-first-heading' },
      ],
      [
        { name: 'body-parser-output', type: 'css', value: '#mw-content-text .mw-parser-output' },
        { name: 'body-content-text', type: 'css', value: '#mw-content-text' },
      ],
    ),
  },
  {
    name: 'wikipedia-zh',
    url: 'https://zh.wikipedia.org/wiki/网页浏览器',
    waitFor: '#firstHeading',
    rule: articleDoc(
      {
        id: 'article-page',
        include: [{ protocol: 'https', hostname: '*.wikipedia.org', pathname: '/wiki/*' }],
      },
      [
        { name: 'title-first-heading', type: 'css', value: '#firstHeading' },
        { name: 'title-mw-first-heading', type: 'css', value: 'h1.mw-first-heading' },
      ],
      [
        { name: 'body-parser-output', type: 'css', value: '#mw-content-text .mw-parser-output' },
        { name: 'body-content-text', type: 'css', value: '#mw-content-text' },
      ],
    ),
  },
  {
    name: 'mdn-document',
    url: 'https://developer.mozilla.org/en-US/docs/Web/API/Document',
    waitFor: 'h1',
    rule: articleDoc(
      {
        id: 'article-page',
        include: [{ protocol: 'https', hostname: 'developer.mozilla.org', pathname: '/en-US/docs/*' }],
      },
      [{ name: 'title-h1', type: 'css', value: 'h1' }],
      [{ name: 'body-main-content', type: 'css', value: 'main#content' }],
    ),
  },
  {
    name: 'github-readme',
    url: 'https://github.com/lete114/chrome-translate',
    waitFor: 'article.markdown-body',
    rule: articleDoc(
      {
        id: 'article-page',
        include: [{ protocol: 'https', hostname: 'github.com', pathname: '/:owner/:repo' }],
      },
      [{ name: 'title-h1', type: 'css', value: 'h1' }],
      [{ name: 'body-markdown', type: 'css', value: 'article.markdown-body' }],
    ),
  },
]

export function createStressRule(): RuleList {
  return doc(
    { id: 'stress-page', include: [{ pathname: '/*' }] },
    [
      {
        name: 'stress-all-css',
        match: 'stress-page',
        semantics: ['main-content'],
        locators: [{ name: 'css-all', type: 'css', value: '*' }],
      },
      {
        name: 'stress-all-xpath',
        match: 'stress-page',
        semantics: ['article'],
        locators: [{ name: 'xpath-all', type: 'xpath', value: '//*' }],
      },
      {
        name: 'stress-class-css',
        match: 'stress-page',
        semantics: ['comments'],
        locators: [{ name: 'css-class', type: 'css', value: '[class]' }],
      },
    ],
  )
}
