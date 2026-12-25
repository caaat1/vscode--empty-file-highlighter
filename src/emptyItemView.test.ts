import assert from 'node:assert/strict'
import { afterEach, beforeEach, test } from 'node:test'
import { ThemeIcon, Uri } from 'vscode'

import manifest from '../package.json' with { type: 'json' }
import { fake } from '../test/fake/vscode/control.ts'
import { FakeListenerRegistry } from '../test/fake/vscode/event.ts'
import type { FakeTreeView } from '../test/fake/vscode/treeView.ts'

import { createEmptyItemView, emptyItemViewId } from './emptyItemView.ts'
import { EmptyItemIndex } from './folderIndex.ts'
import { message } from './message.ts'

type ReadonlyDisposable = Readonly<{ dispose: () => unknown }>

const disposableList: ReadonlyDisposable[] = []

async function openView(): Promise<FakeTreeView> {
  const index = new EmptyItemIndex()
  const registry = new FakeListenerRegistry<undefined>()
  disposableList.push(...createEmptyItemView(index, registry.event))
  await index.rebuild(false)
  registry.notify(undefined)
  const { treeViewList } = fake
  const [view] = treeViewList
  assert.ok(view !== undefined, 'a view')
  return view
}

beforeEach(() => {
  fake.reset()
})

afterEach(() => {
  for (const disposable of disposableList.splice(0)) {
    disposable.dispose()
  }
})

await test('section: is the one the manifest puts in the Explorer', async () => {
  const { id } = await openView()
  const { contributes } = manifest
  const {
    views: { explorer },
  } = contributes
  assert.equal(id, emptyItemViewId)
  assert.deepEqual(
    explorer.map((view) => view.id),
    [emptyItemViewId]
  )
})

await test('section: lists empty files and folders by path, each with its parent and icon', async () => {
  fake.addFile('/ws/b/e.txt')
  fake.addFile('/ws/z.txt')
  fake.addFile('/ws/full.txt', 'text')
  fake.addFolder('/ws/a/void')
  const view = await openView()
  assert.deepEqual(
    view
      .readRowList()
      .map(({ description, iconPath, resourceUri }) => [
        resourceUri.path,
        description,
        iconPath,
      ]),
    [
      ['/ws/a/void', 'a', ThemeIcon.Folder],
      ['/ws/b/e.txt', 'b', ThemeIcon.File],
      ['/ws/z.txt', '', ThemeIcon.File],
    ]
  )
})

await test('section: a click opens a file and reveals a folder', async () => {
  fake.addFile('/ws/e.txt')
  fake.addFolder('/ws/void')
  const view = await openView()
  assert.deepEqual(
    view.readRowList().map((row) => ({ command: row.command })),
    [
      {
        command: {
          arguments: [Uri.file('/ws/e.txt')],
          command: 'vscode.open',
          title: message.view.command.open,
        },
      },
      {
        command: {
          arguments: [Uri.file('/ws/void')],
          command: 'revealInExplorer',
          title: message.view.command.reveal,
        },
      },
    ]
  )
})

await test('section: its heading gives the count', async () => {
  fake.addFile('/ws/e.txt')
  fake.addFolder('/ws/void')
  const view = await openView()
  assert.equal(
    view.description,
    message.view.count({ fileCount: 1, folderCount: 1 })
  )
  assert.equal(view.message, '')
})

await test('section: says so when nothing is empty', async () => {
  fake.addFile('/ws/full.txt', 'text')
  const view = await openView()
  assert.equal(view.description, '')
  assert.equal(view.message, message.view.none)
  assert.deepEqual(view.readRowList(), [])
})
