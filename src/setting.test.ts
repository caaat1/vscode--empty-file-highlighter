import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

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

beforeEach(() => {
  fake.reset()
})

await Promise.all(
  caseList.map(async ([read, key, fallback]) => {
    await test(`${read.name}: follows a boolean`, () => {
      fake.set({ [key]: true })
      assert.equal(read(), true)
      fake.set({ [key]: false })
      assert.equal(read(), false)
    })

    await test(`${read.name}: falls back to the manifest's default (${String(fallback)}) when unset`, () => {
      assert.equal(read(), fallback)
    })

    await Promise.all(
      notBooleanList.map(async (value) => {
        await test(`${read.name}: falls back to the default when set to ${JSON.stringify(value)}`, () => {
          fake.set({ [key]: value })
          assert.equal(read(), fallback)
        })
      })
    )
  })
)
