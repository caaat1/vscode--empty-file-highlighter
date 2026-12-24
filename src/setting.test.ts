import assert from 'node:assert/strict'
import { beforeEach, describe, it } from 'node:test'

import manifest from '../package.json' with { type: 'json' }
import { fake } from '../test/fake/vscode.ts'

import { isFolderMarkOn, isWhitespaceOnlyOn } from './setting.ts'

const declared = manifest.contributes.configuration.properties

const notBooleanList: readonly unknown[] = [
  'off',
  'on',
  'true',
  'false',
  1,
  0,
  null,
]

const caseList = [
  [
    isWhitespaceOnlyOn,
    'emptyFiles.whitespaceOnly',
    declared['emptyFiles.whitespaceOnly'].default,
  ],
  [
    isFolderMarkOn,
    'emptyFiles.folders',
    declared['emptyFiles.folders'].default,
  ],
] as const

for (const [read, key, fallback] of caseList) {
  describe(read.name, () => {
    beforeEach(() => {
      fake.reset()
    })

    it('follows a boolean', () => {
      fake.set({ [key]: true })
      assert.equal(read(), true)
      fake.set({ [key]: false })
      assert.equal(read(), false)
    })

    it(`falls back to the manifest's default (${String(fallback)}) when unset`, () => {
      assert.equal(read(), fallback)
    })

    for (const value of notBooleanList) {
      it(`falls back to the default when set to ${JSON.stringify(value)}`, () => {
        fake.set({ [key]: value })
        assert.equal(read(), fallback)
      })
    }
  })
}
