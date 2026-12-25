import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, mock, test } from 'node:test'
import { setImmediate as waitForImmediate } from 'node:timers/promises'
import {
  type ExtensionContext,
  type FileDecoration,
  FileSystemError,
  Uri,
} from 'vscode'

import manifest from '../package.json' with { type: 'json' }
import { fake } from '../test/fake/vscode/control.ts'
import type { FakeWatcherKind } from '../test/fake/vscode/type.ts'

import {
  EmptyFileDecorationProvider,
  activate,
  batchDelayMs,
} from './extension.ts'
import { message } from './message.ts'

type WatcherEvent = readonly [FakeWatcherKind, string]

type Start = Readonly<{
  provider: EmptyFileDecorationProvider
  refreshed: unknown
}>

const { contributes } = manifest

const {
  configuration: { properties: declared },
} = contributes

const readme = await readFile(new URL('../readme.md', import.meta.url), 'utf8')

const contextList: ExtensionContext[] = []

function disposeContext(): void {
  for (const context of contextList.splice(0)) {
    for (const disposable of context.subscriptions) {
      disposable.dispose()
    }
  }
}

function isUriList(value: unknown): value is Uri[] {
  return Array.isArray(value) && value.every((item) => item instanceof Uri)
}

function readPathList(value: unknown): string[] {
  assert.ok(isUriList(value))
  return value
    .map((uri) => uri.path)
    .toSorted((left, right) => left.localeCompare(right))
}

async function start(): Promise<Start> {
  const context = fake.createContext()
  contextList.push(context)
  activate(context)
  const { providerList } = fake
  const [provider] = providerList
  assert.ok(provider instanceof EmptyFileDecorationProvider)
  const refreshed = await fake.waitForFirst(provider.onDidChangeFileDecorations)
  return { provider, refreshed }
}

async function waitForBatch(
  provider: Readonly<EmptyFileDecorationProvider>,
  eventList: readonly WatcherEvent[]
): Promise<unknown> {
  const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
  for (const [kind, filePath] of eventList) {
    fake.emit(kind, filePath)
  }
  mock.timers.tick(batchDelayMs)
  return await refreshed
}

function createWithinDelay(filePathList: readonly string[]): void {
  for (const filePath of filePathList) {
    fake.addFile(filePath)
    fake.emit('create', filePath)
    mock.timers.tick(batchDelayMs - 1)
  }
}

async function readDecoration(
  provider: Readonly<EmptyFileDecorationProvider>,
  filePath: string
): Promise<FileDecoration | undefined> {
  return await provider.provideFileDecoration(Uri.file(filePath))
}

async function readMark(
  provider: Readonly<EmptyFileDecorationProvider>,
  filePath: string
): Promise<FileDecoration> {
  const decoration = await readDecoration(provider, filePath)
  assert.ok(decoration !== undefined, `${filePath} is marked`)
  return decoration
}

async function readBadge(
  provider: Readonly<EmptyFileDecorationProvider>,
  filePath: string
): Promise<string | undefined> {
  const { badge } = await readMark(provider, filePath)
  return badge
}

async function readTooltip(
  provider: Readonly<EmptyFileDecorationProvider>,
  filePath: string
): Promise<string | undefined> {
  const { tooltip } = await readMark(provider, filePath)
  return tooltip
}

function countRefresh(
  provider: Readonly<EmptyFileDecorationProvider>
): () => number {
  let refreshCount = 0
  provider.onDidChangeFileDecorations(() => {
    refreshCount += 1
  })
  function readRefreshCount(): number {
    return refreshCount
  }
  return readRefreshCount
}

function readChannel(): (typeof fake.channelList)[number] {
  const { channelList } = fake
  const [channel] = channelList
  assert.ok(channel !== undefined, 'an Output channel')
  return channel
}

function readLineList(level: string): (Readonly<Error> | string)[] {
  return readChannel()
    .lineList.filter((line) => line.level === level)
    .map((line) => line.value)
}

function readInfoLine(): string {
  const [line] = readLineList('info')
  assert.ok(typeof line === 'string', 'an info line')
  return line
}

beforeEach(() => {
  fake.reset()
  mock.timers.enable({ apis: ['Date', 'setTimeout'] })
})

afterEach(() => {
  disposeContext()
  mock.timers.reset()
  mock.restoreAll()
})

await test('activation: registers one provider; disposing the context releases all it set up', async () => {
  await start()
  assert.equal(fake.providerList.length, 1)
  assert.equal(fake.watcherList.length, 1)
  assert.ok(fake.listenerCount > 0)

  disposeContext()
  assert.equal(fake.providerList.length, 0)
  assert.equal(fake.watcherList.length, 0)
  assert.equal(fake.listenerCount, 0)
  assert.equal(fake.channelList.length, 0)
  assert.equal(fake.treeViewList.length, 0)
})

await test('activation: watches every file of the workspace', async () => {
  await start()
  assert.equal(fake.watcherList.at(0)?.glob, '**/*')
})

await test('activation: builds the folder index, then refreshes every decoration', async () => {
  fake.addFile('/ws/sub/e.txt')
  const { provider, refreshed } = await start()
  assert.equal(refreshed, undefined)
  assert.equal(
    await readBadge(provider, '/ws/sub'),
    message.badge.folderHolding
  )
})

await test('activation: refreshes nothing more until something changes', async () => {
  const { provider } = await start()
  const readRefreshCount = countRefresh(provider)
  mock.timers.tick(60_000)
  await waitForImmediate()
  assert.equal(readRefreshCount(), 0)
})

await test("file badges: marks a 0-byte file with the manifest's default badge", async () => {
  fake.addFile('/ws/e.txt')
  const { provider } = await start()
  const decoration = await readMark(provider, '/ws/e.txt')
  assert.equal(decoration.badge, declared['emptyFiles.badgeStyle'].default)
  assert.equal(decoration.tooltip, message.tooltip.fileEmpty)
})

await test('file badges: leaves unmarked a file with content, a gone file and a folder with none empty', async () => {
  fake.addFile('/ws/full.txt', 'text')
  fake.addFile('/ws/sub/full.txt', 'text')
  const { provider } = await start()
  assert.equal(await readDecoration(provider, '/ws/full.txt'), undefined)
  assert.equal(await readDecoration(provider, '/ws/gone.txt'), undefined)
  assert.equal(await readDecoration(provider, '/ws/sub'), undefined)
})

await test('file badges: does not even stat a URI without a file system behind it', async () => {
  const { provider } = await start()
  const {
    countMap: { stat: statCount },
  } = fake
  assert.equal(
    await provider.provideFileDecoration(Uri.parse('output://channel')),
    undefined
  )
  assert.equal(fake.countMap.stat, statCount)
})

await test('file badges: sets no colour and does not propagate', async () => {
  fake.addFile('/ws/sub/e.txt')
  const { provider } = await start()
  const decorationList = await Promise.all([
    readMark(provider, '/ws/sub/e.txt'),
    readMark(provider, '/ws/sub'),
  ])
  for (const { color, propagate } of decorationList) {
    assert.equal(color, undefined)
    assert.equal(propagate, false)
  }
})

await test('folder badges: marks a folder holding empty files at any depth, with the count', async () => {
  fake.addFile('/ws/a/one.txt')
  fake.addFile('/ws/a/b/two.txt')
  const { provider } = await start()
  const outer = await readMark(provider, '/ws/a')
  assert.equal(outer.badge, message.badge.folderHolding)
  assert.equal(
    outer.tooltip,
    message.tooltip.folderHolding({ fileCount: 2, folderCount: 0 })
  )
  assert.equal(
    await readTooltip(provider, '/ws/a/b'),
    message.tooltip.folderHolding({ fileCount: 1, folderCount: 0 })
  )
})

await test('folder badges: marks no folder when the folders option is off', async () => {
  fake.addFile('/ws/a/e.txt')
  fake.addFolder('/ws/void')
  fake.set({ 'emptyFiles.folders': false })
  const { provider } = await start()
  assert.equal(await readDecoration(provider, '/ws/a'), undefined)
  assert.equal(await readDecoration(provider, '/ws/void'), undefined)
  assert.equal(
    await readBadge(provider, '/ws/a/e.txt'),
    message.badge.fileDefault
  )
})

await test('folder badges: uses the glyph that the setting and the readme name', async () => {
  fake.addFile('/ws/a/e.txt')
  const { provider } = await start()
  const glyph = `\`${String(await readBadge(provider, '/ws/a'))}\``
  assert.ok(declared['emptyFiles.folders'].markdownDescription.includes(glyph))
  assert.ok(readme.includes(glyph))
})

await test('live updates: a file gaining content: one refresh, naming it and the folders above it', async () => {
  fake.addFile('/ws/a/e.txt')
  const { provider } = await start()
  fake.addFile('/ws/a/e.txt', 'text')
  const refreshed = await waitForBatch(provider, [['change', '/ws/a/e.txt']])
  assert.deepEqual(readPathList(refreshed), ['/ws', '/ws/a', '/ws/a/e.txt'])
  assert.equal(await readDecoration(provider, '/ws/a'), undefined)
})

await test('live updates: events within the batch delay: one refresh, each URI named once', async () => {
  const { provider } = await start()
  const readRefreshCount = countRefresh(provider)
  createWithinDelay(['/ws/1.txt', '/ws/2.txt', '/ws/3.txt'])
  assert.equal(readRefreshCount(), 0)

  const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
  mock.timers.tick(1)
  assert.deepEqual(readPathList(await refreshed), [
    '/ws',
    '/ws/1.txt',
    '/ws/2.txt',
    '/ws/3.txt',
  ])
  assert.equal(readRefreshCount(), 1)
})

await test('live updates: a folder moved in as one event: counted whole', async () => {
  const { provider } = await start()
  fake.addFile('/ws/moved/in/e.txt')
  const refreshed = await waitForBatch(provider, [['create', '/ws/moved']])
  assert.deepEqual(readPathList(refreshed), [
    '/ws',
    '/ws/moved',
    '/ws/moved/in',
  ])
  assert.equal(
    await readBadge(provider, '/ws/moved'),
    message.badge.folderHolding
  )
})

await test('live updates: a deleted folder: its mark goes with it', async () => {
  fake.addFile('/ws/a/b/e.txt')
  const { provider } = await start()
  fake.remove('/ws/a/b')
  await waitForBatch(provider, [['delete', '/ws/a/b']])
  assert.equal(await readBadge(provider, '/ws/a'), message.badge.folderEmpty)
})

await test('empty folder badges: marks an empty folder, and the folders above it by count', async () => {
  fake.addFolder('/ws/a/void')
  fake.addFile('/ws/a/e.txt')
  const { provider } = await start()
  const decoration = await readMark(provider, '/ws/a/void')
  assert.equal(decoration.badge, message.badge.folderEmpty)
  assert.equal(decoration.tooltip, message.tooltip.folderEmpty)
  assert.equal(decoration.color, undefined)
  assert.equal(decoration.propagate, false)
  assert.equal(
    await readTooltip(provider, '/ws/a'),
    message.tooltip.folderHolding({ fileCount: 1, folderCount: 1 })
  )
})

await test('empty folder badges: a file created inside takes the mark away', async () => {
  fake.addFolder('/ws/a')
  const { provider } = await start()
  fake.addFile('/ws/a/full.txt', 'text')
  const refreshed = await waitForBatch(provider, [['create', '/ws/a/full.txt']])
  assert.deepEqual(readPathList(refreshed), ['/ws', '/ws/a', '/ws/a/full.txt'])
  assert.equal(await readDecoration(provider, '/ws/a'), undefined)
})

await test('empty folder badges: deleting the last file inside brings the mark', async () => {
  fake.addFile('/ws/a/full.txt', 'text')
  const { provider } = await start()
  fake.remove('/ws/a/full.txt')
  await waitForBatch(provider, [['delete', '/ws/a/full.txt']])
  assert.equal(await readBadge(provider, '/ws/a'), message.badge.folderEmpty)
})

await test('section: follows the workspace as it changes', async () => {
  const { provider } = await start()
  const { treeViewList } = fake
  const [view] = treeViewList
  assert.ok(view !== undefined, 'a view')
  assert.equal(view.message, message.view.none)
  fake.addFile('/ws/e.txt')
  const changed = fake.waitForNext(provider.onDidChangeIndex)
  await waitForBatch(provider, [['create', '/ws/e.txt']])
  await changed
  assert.deepEqual(
    view.readRowList().map(({ resourceUri }) => resourceUri.path),
    ['/ws/e.txt']
  )
})

await test("logging: logs to an Output channel of the extension's display name", async () => {
  await start()
  assert.equal(fake.channelList.length, 1)
  const channel = readChannel()
  assert.equal(channel.name, manifest.displayName)
  assert.deepEqual(channel.option, { log: true })
})

await test('logging: logs what the folder scan found', async () => {
  fake.addFile('/ws/a/one.txt')
  fake.addFile('/ws/a/two.txt')
  fake.addFile('/ws/full.txt', 'text')
  await start()
  assert.equal(
    readInfoLine(),
    message.output.line.folderScan({ fileCount: 2, folderCount: 0 }, 3, 0)
  )
})

await test('logging: logs a single empty file in the singular', async () => {
  fake.addFile('/ws/one.txt')
  await start()
  assert.equal(
    readInfoLine(),
    message.output.line.folderScan({ fileCount: 1, folderCount: 0 }, 1, 0)
  )
})

await test('logging: logs no scan with folder marks off', async () => {
  fake.set({ 'emptyFiles.folders': false })
  await start()
  assert.deepEqual(readLineList('info'), [])
})

await test('logging: logs a file system error to the channel, not the console', async () => {
  const consoleError = mock.method(console, 'error')
  const { provider } = await start()
  fake.fail('/ws/locked.txt', 'NoPermissions')
  assert.equal(await readDecoration(provider, '/ws/locked.txt'), undefined)
  const [error, ...restList] = readLineList('error')
  assert.ok(error instanceof FileSystemError)
  assert.equal(error.code, 'NoPermissions')
  assert.deepEqual(restList, [])
  assert.equal(consoleError.mock.callCount(), 0)
})

await test('logging: takes a file gone before it is asked about as no error', async () => {
  const { provider } = await start()
  await readDecoration(provider, '/ws/gone.txt')
  assert.deepEqual(readLineList('error'), [])
})

await test('settings and workspace folders: badgeStyle: refreshes every decoration, without rescanning', async () => {
  const { provider } = await start()
  const {
    countMap: { readDirectory: listingCount },
  } = fake
  const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
  fake.change({ 'emptyFiles.badgeStyle': '◎' })
  assert.equal(await refreshed, undefined)
  assert.equal(fake.countMap.readDirectory, listingCount)
})

const indexSettingList = [
  ['emptyFiles.folders', true],
  ['emptyFiles.whitespaceOnly', true],
  ['files.exclude', { '**/out': true }],
  ['search.exclude', { '**/out': true }],
] as const

await Promise.all(
  indexSettingList.map(async ([key, value]) => {
    await test(`settings and workspace folders: ${key}: rescans, then refreshes every decoration`, async () => {
      const { provider } = await start()
      const {
        countMap: { readDirectory: listingCount },
      } = fake
      const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
      fake.change({ [key]: value })
      assert.equal(await refreshed, undefined)
      assert.ok(fake.countMap.readDirectory > listingCount)
    })
  })
)

await test('settings and workspace folders: folders turned off, then on: the marks go, then come back', async () => {
  fake.addFile('/ws/a/e.txt')
  const { provider } = await start()

  const offRefreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
  fake.change({ 'emptyFiles.folders': false })
  await offRefreshed
  assert.equal(await readDecoration(provider, '/ws/a'), undefined)

  const onRefreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
  fake.change({ 'emptyFiles.folders': true })
  await onRefreshed
  assert.equal(await readBadge(provider, '/ws/a'), message.badge.folderHolding)
})

await test("settings and workspace folders: another extension's setting: nothing", async () => {
  const { provider } = await start()
  const readRefreshCount = countRefresh(provider)
  fake.change({ 'editor.fontSize': 14 })
  await waitForImmediate()
  assert.equal(readRefreshCount(), 0)
})

await test('settings and workspace folders: workspace folders added: rescans them', async () => {
  fake.addFile('/other/e.txt')
  const { provider } = await start()
  const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
  fake.setFolderList(['/ws', '/other'])
  await refreshed
  assert.equal(await readBadge(provider, '/other'), message.badge.folderHolding)
})
