import assert from 'node:assert/strict'
import { test } from 'node:test'

import { createGlobMatcher } from './glob.ts'

type GlobVerdict = 'does not match' | 'matches'

type GlobCase = readonly [string, GlobVerdict, string]

async function check(
  group: string,
  caseList: readonly GlobCase[]
): Promise<undefined> {
  await Promise.all(
    caseList.map(async ([glob, verdict, filePath]) => {
      await test(`${group}: ${glob} ${verdict} ${filePath}`, () => {
        assert.equal(createGlobMatcher(glob)(filePath), verdict === 'matches')
      })
    })
  )
}

await check("VS Code's default excludes", [
  ['**/.git', 'matches', '.git'],
  ['**/.git', 'matches', 'a/b/.git'],
  ['**/.git', 'does not match', '.github'],
  ['**/node_modules', 'matches', 'node_modules'],
  ['**/node_modules', 'matches', 'pkg/node_modules'],
  ['**/node_modules', 'does not match', 'node_modules/x'],
  ['**/*.code-search', 'matches', 'a/b.code-search'],
  ['**/.DS_Store', 'matches', 'x/.DS_Store'],
])

await check('`*` stays within one segment', [
  ['*.log', 'matches', 'a.log'],
  ['*.log', 'does not match', 'dir/a.log'],
  ['build', 'matches', 'build'],
  ['build', 'does not match', 'src/build'],
])

await check('`**` spans segments', [
  ['a/**/b', 'matches', 'a/b'],
  ['a/**/b', 'matches', 'a/x/y/b'],
  ['a/**/b', 'does not match', 'a/xb'],
  ['out/**', 'matches', 'out'],
  ['out/**', 'matches', 'out/a/b'],
  ['out/**', 'does not match', 'outer'],
])

await check('`?` is one character of a segment', [
  ['file?.txt', 'matches', 'file1.txt'],
  ['file?.txt', 'does not match', 'file/.txt'],
])

await check('braces, nested too', [
  ['**/*.{js,ts}', 'matches', 'a/b.ts'],
  ['**/*.{js,ts}', 'does not match', 'a/b.css'],
  ['{a,{b,c}}/x', 'matches', 'c/x'],
  ['{a,{b,c}}/x', 'does not match', 'd/x'],
])

await check('character sets', [
  ['[abc].txt', 'matches', 'b.txt'],
  ['[!abc].txt', 'does not match', 'b.txt'],
  ['[!abc].txt', 'matches', 'd.txt'],
  ['[a-c]x', 'matches', 'bx'],
])

await check('everything else is literal', [
  ['a+b(1).txt', 'matches', 'a+b(1).txt'],
  ['a.b', 'does not match', 'axb'],
  ['a{b', 'matches', 'a{b'],
  ['a[b', 'matches', 'a[b'],
])

await check('case matters', [['**/Thumbs.db', 'does not match', 'thumbs.db']])

await check('a bracket or a reversed range inside a set', [
  ['[][a-c]', 'matches', '['],
  ['[][a-c]', 'matches', ']'],
  ['[][a-c]', 'matches', 'b'],
  ['[][a-c]', 'does not match', 'd'],
  ['[z-a]', 'does not match', 'm'],
])

await check('a line break in a name is a character like any other', [
  ['**/a', 'matches', 'x\ny/a'],
])

const hostileGlobList = [
  `${'*a'.repeat(20)}b`,
  `${'**/a/'.repeat(20)}b`,
  `${'{a,a}'.repeat(40)}b`,
] as const

await Promise.all(
  hostileGlobList.map(async (glob) => {
    await test(`a hostile pattern ends soon: ${glob}`, () => {
      const start = performance.now()
      assert.equal(createGlobMatcher(glob)('a'.repeat(200)), false)
      assert.equal(createGlobMatcher(glob)('a/'.repeat(100)), false)
      assert.ok(performance.now() - start < 1000)
    })
  })
)
