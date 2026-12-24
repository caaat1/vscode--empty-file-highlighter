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
import { type FakeWatcherKind, fake } from '../test/fake/vscode.ts'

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

const declared = manifest.contributes.configuration.properties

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
  const [provider] = fake.providerList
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
  assert.ok(decoration, `${filePath} is marked`)
  return decoration
}

function countRefresh(
  provider: Readonly<EmptyFileDecorationProvider>
): () => number {
  let refreshCount = 0
  provider.onDidChangeFileDecorations(() => {
    refreshCount += 1
  })
  return () => refreshCount
}

function readChannel(): (typeof fake.channelList)[number] {
  const [channel] = fake.channelList
  assert.ok(channel, 'an Output channel')
  return channel
}

function readLineList(level: string): unknown[] {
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
    (await readMark(provider, '/ws/sub')).badge,
    message.badge.folder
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

await test('file badges: uses the badge picked under badgeStyle', async () => {
  fake.addFile('/ws/e.txt')
  fake.set({ 'emptyFiles.badgeStyle': '0B' })
  const { provider } = await start()
  assert.equal((await readMark(provider, '/ws/e.txt')).badge, '0B')
})

await test('file badges: marks a whitespace-only file when that option is on, with its size', async () => {
  fake.addFile('/ws/one.txt', '\n')
  fake.addFile('/ws/two.txt', '\n\n')
  fake.set({ 'emptyFiles.whitespaceOnly': true })
  const { provider } = await start()
  assert.equal(
    (await readMark(provider, '/ws/one.txt')).tooltip,
    message.tooltip.fileWhitespace(1)
  )
  assert.equal(
    (await readMark(provider, '/ws/two.txt')).tooltip,
    message.tooltip.fileWhitespace(2)
  )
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
  const statCount = fake.countMap.stat
  assert.equal(
    await provider.provideFileDecoration(Uri.parse('output://channel')),
    undefined
  )
  assert.equal(fake.countMap.stat, statCount)
})

await test('file badges: sets no colour and does not propagate', async () => {
  fake.addFile('/ws/sub/e.txt')
  const { provider } = await start()
  for (const filePath of ['/ws/sub/e.txt', '/ws/sub']) {
    const decoration = await readMark(provider, filePath)
    assert.equal(decoration.color, undefined)
    assert.equal(decoration.propagate, false)
  }
})

await test('folder badges: marks a folder holding empty files at any depth, with the count', async () => {
  fake.addFile('/ws/a/one.txt')
  fake.addFile('/ws/a/b/two.txt')
  const { provider } = await start()
  const outer = await readMark(provider, '/ws/a')
  assert.equal(outer.badge, message.badge.folder)
  assert.equal(outer.tooltip, message.tooltip.folderEmpty(2))
  assert.equal(
    (await readMark(provider, '/ws/a/b')).tooltip,
    message.tooltip.folderEmpty(1)
  )
})

await test('folder badges: says whitespace-only too when that option is on', async () => {
  fake.addFile('/ws/a/blank.txt', '\n')
  fake.set({ 'emptyFiles.whitespaceOnly': true })
  const { provider } = await start()
  assert.equal(
    (await readMark(provider, '/ws/a')).tooltip,
    message.tooltip.folderEmptyOrWhitespace(1)
  )
})

await test('folder badges: marks no folder when the folders option is off', async () => {
  fake.addFile('/ws/a/e.txt')
  fake.set({ 'emptyFiles.folders': false })
  const { provider } = await start()
  assert.equal(await readDecoration(provider, '/ws/a'), undefined)
  assert.equal(
    (await readMark(provider, '/ws/a/e.txt')).badge,
    message.badge.fileDefault
  )
})

await test('folder badges: uses the glyph that the setting and the readme name', async () => {
  fake.addFile('/ws/a/e.txt')
  const { provider } = await start()
  const glyph = `\`${String((await readMark(provider, '/ws/a')).badge)}\``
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
  for (const name of ['1', '2', '3']) {
    fake.addFile(`/ws/${name}.txt`)
    fake.emit('create', `/ws/${name}.txt`)
    mock.timers.tick(batchDelayMs - 1)
  }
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
    (await readMark(provider, '/ws/moved')).badge,
    message.badge.folder
  )
})

await test('live updates: a deleted folder: its mark goes with it', async () => {
  fake.addFile('/ws/a/b/e.txt')
  const { provider } = await start()
  fake.remove('/ws/a/b')
  await waitForBatch(provider, [['delete', '/ws/a/b']])
  assert.equal(await readDecoration(provider, '/ws/a'), undefined)
})

await test('manifest: titles the settings with the display name: they sit right under its heading', () => {
  assert.equal(manifest.contributes.configuration.title, manifest.displayName)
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
  assert.equal(readInfoLine(), message.output.line.folderScan(2, 3, 0))
})

await test('logging: logs a single empty file in the singular', async () => {
  fake.addFile('/ws/one.txt')
  await start()
  assert.equal(readInfoLine(), message.output.line.folderScan(1, 1, 0))
})

await test('logging: logs no scan with folder marks off', async () => {
  fake.set({ 'emptyFiles.folders': false })
  await start()
  assert.deepEqual(readLineList('info'), [])
})

await test('logging: logs a file system error to the channel, not the console', async () => {
  const consoleError = mock.method(console, 'error', () => {})
  const { provider } = await start()
  fake.fail('/ws/locked.txt', 'NoPermissions')
  assert.equal(await readDecoration(provider, '/ws/locked.txt'), undefined)
  assert.deepEqual(
    readLineList('error').map((value) =>
      value instanceof FileSystemError ? value.code : value
    ),
    ['NoPermissions']
  )
  assert.equal(consoleError.mock.callCount(), 0)
})

await test('logging: takes a file gone before it is asked about as no error', async () => {
  const { provider } = await start()
  await readDecoration(provider, '/ws/gone.txt')
  assert.deepEqual(readLineList('error'), [])
})

await test('settings and workspace folders: badgeStyle: refreshes every decoration, without rescanning', async () => {
  const { provider } = await start()
  const listingCount = fake.countMap.readDirectory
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
      const listingCount = fake.countMap.readDirectory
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
  assert.equal((await readMark(provider, '/ws/a')).badge, message.badge.folder)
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
  assert.equal((await readMark(provider, '/other')).badge, message.badge.folder)
})
