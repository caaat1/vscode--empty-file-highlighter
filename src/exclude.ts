import { workspace } from 'vscode'

import { type GlobMatcher, createGlobMatcher } from './glob.ts'

const excludeSectionList = ['files', 'search'] as const

function isNeverExcluded(): boolean {
  return false
}

function createExcludeMatcher(): GlobMatcher {
  const matcherList = excludeSectionList.flatMap((section) => {
    const excludeMap = workspace
      .getConfiguration(section)
      .get<Readonly<Record<string, unknown>>>('exclude', {})
    return Object.entries(excludeMap)
      .filter(([, value]) => value === true)
      .map(([glob]) => createGlobMatcher(glob))
  })
  function isExcluded(relativePath: string): boolean {
    return matcherList.some((matches) => matches(relativePath))
  }
  return isExcluded
}

export { createExcludeMatcher, isNeverExcluded }
