import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { Uri } from 'vscode'

import { fake } from '../test/fake/vscode/control.ts'

import { findFolderDecoration, readFileDecoration } from './decoration.ts'
import { EmptyItemIndex } from './folderIndex.ts'
import { message } from './message.ts'

beforeEach(() => {
  fake.reset()
})

await test('file badge: uses the badge picked under badgeStyle', async () => {
  fake.addFile('/ws/e.txt')
  fake.set({ 'emptyFiles.badgeStyle': '0B' })
  const decoration = await readFileDecoration(Uri.file('/ws/e.txt'))
  assert.equal(decoration?.badge, '0B')
})

await test('folder badge: says whitespace-only too when that option is on', async () => {
  fake.addFile('/ws/a/blank.txt', ' ')
  fake.set({ 'emptyFiles.whitespaceOnly': true })
  const index = new EmptyItemIndex()
  await index.rebuild(true)
  assert.equal(
    findFolderDecoration(Uri.file('/ws/a'), index)?.tooltip,
    message.tooltip.folderHoldingWhitespace({ fileCount: 1, folderCount: 0 })
  )
})

const whitespaceList = [
  ['/ws/one.txt', '\n'],
  ['/ws/two.txt', '\n\n'],
] as const

await Promise.all(
  whitespaceList.map(async ([filePath, content]) => {
    await test(`file badge: whitespace only, size ${String(content.length)}`, async () => {
      fake.addFile(filePath, content)
      fake.set({ 'emptyFiles.whitespaceOnly': true })
      const decoration = await readFileDecoration(Uri.file(filePath))
      assert.equal(
        decoration?.tooltip,
        message.tooltip.fileWhitespace(content.length)
      )
    })
  })
)
