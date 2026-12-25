import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'

import manifest from '../package.json' with { type: 'json' }
import { fake } from '../test/fake/vscode/control.ts'

import { isFolderMarkOn, isWhitespaceOnlyOn } from './setting.ts'

const { contributes } = manifest

const {
  configuration: { properties: declared },
} = contributes

const notBooleanTextList = [
  '"off"',
  '"on"',
  '"true"',
  '"false"',
  '1',
  '0',
  'null',
] as const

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

await test('manifest: titles the settings with the display name: they sit right under its heading', () => {
  assert.equal(contributes.configuration.title, manifest.displayName)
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
      notBooleanTextList.map(async (text) => {
        await test(`${read.name}: falls back to the default when set to ${text}`, () => {
          const value: unknown = JSON.parse(text)
          fake.set({ [key]: value })
          assert.equal(read(), fallback)
        })
      })
    )
  })
)
