import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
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

describe('extension', () => {
  beforeEach(() => {
    fake.reset()
    mock.timers.enable({ apis: ['Date', 'setTimeout'] })
  })

  afterEach(() => {
    disposeContext()
    mock.timers.reset()
    mock.restoreAll()
  })

  describe('activation', () => {
    it('registers one provider; disposing the context releases all it set up', async () => {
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

    it('watches every file of the workspace', async () => {
      await start()
      assert.equal(fake.watcherList.at(0)?.glob, '**/*')
    })

    it('builds the folder index, then refreshes every decoration', async () => {
      fake.addFile('/ws/sub/e.txt')
      const { provider, refreshed } = await start()
      assert.equal(refreshed, undefined)
      assert.equal(
        (await readMark(provider, '/ws/sub')).badge,
        message.badge.folder
      )
    })

    it('refreshes nothing more until something changes', async () => {
      const { provider } = await start()
      const readRefreshCount = countRefresh(provider)
      mock.timers.tick(60_000)
      await waitForImmediate()
      assert.equal(readRefreshCount(), 0)
    })
  })

  describe('file badges', () => {
    it("marks a 0-byte file with the manifest's default badge", async () => {
      fake.addFile('/ws/e.txt')
      const { provider } = await start()
      const decoration = await readMark(provider, '/ws/e.txt')
      assert.equal(decoration.badge, declared['emptyFiles.badgeStyle'].default)
      assert.equal(decoration.tooltip, message.tooltip.fileEmpty)
    })

    it('uses the badge picked under badgeStyle', async () => {
      fake.addFile('/ws/e.txt')
      fake.set({ 'emptyFiles.badgeStyle': '0B' })
      const { provider } = await start()
      assert.equal((await readMark(provider, '/ws/e.txt')).badge, '0B')
    })

    it('marks a whitespace-only file when that option is on, with its size', async () => {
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

    it('leaves unmarked a file with content, a gone file and a folder with none empty', async () => {
      fake.addFile('/ws/full.txt', 'text')
      fake.addFile('/ws/sub/full.txt', 'text')
      const { provider } = await start()
      assert.equal(await readDecoration(provider, '/ws/full.txt'), undefined)
      assert.equal(await readDecoration(provider, '/ws/gone.txt'), undefined)
      assert.equal(await readDecoration(provider, '/ws/sub'), undefined)
    })

    it('does not even stat a URI without a file system behind it', async () => {
      const { provider } = await start()
      const statCount = fake.countMap.stat
      assert.equal(
        await provider.provideFileDecoration(Uri.parse('output://channel')),
        undefined
      )
      assert.equal(fake.countMap.stat, statCount)
    })

    it('sets no colour and does not propagate', async () => {
      fake.addFile('/ws/sub/e.txt')
      const { provider } = await start()
      for (const filePath of ['/ws/sub/e.txt', '/ws/sub']) {
        const decoration = await readMark(provider, filePath)
        assert.equal(decoration.color, undefined)
        assert.equal(decoration.propagate, false)
      }
    })
  })

  describe('folder badges', () => {
    it('marks a folder holding empty files at any depth, with the count', async () => {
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

    it('says whitespace-only too when that option is on', async () => {
      fake.addFile('/ws/a/blank.txt', '\n')
      fake.set({ 'emptyFiles.whitespaceOnly': true })
      const { provider } = await start()
      assert.equal(
        (await readMark(provider, '/ws/a')).tooltip,
        message.tooltip.folderEmptyOrWhitespace(1)
      )
    })

    it('marks no folder when the folders option is off', async () => {
      fake.addFile('/ws/a/e.txt')
      fake.set({ 'emptyFiles.folders': false })
      const { provider } = await start()
      assert.equal(await readDecoration(provider, '/ws/a'), undefined)
      assert.equal(
        (await readMark(provider, '/ws/a/e.txt')).badge,
        message.badge.fileDefault
      )
    })

    it('uses the glyph that the setting and the readme name', async () => {
      fake.addFile('/ws/a/e.txt')
      const { provider } = await start()
      const glyph = `\`${String((await readMark(provider, '/ws/a')).badge)}\``
      assert.ok(
        declared['emptyFiles.folders'].markdownDescription.includes(glyph)
      )
      assert.ok(readme.includes(glyph))
    })
  })

  describe('live updates', () => {
    it('a file gaining content: one refresh, naming it and the folders above it', async () => {
      fake.addFile('/ws/a/e.txt')
      const { provider } = await start()
      fake.addFile('/ws/a/e.txt', 'text')
      const refreshed = await waitForBatch(provider, [
        ['change', '/ws/a/e.txt'],
      ])
      assert.deepEqual(readPathList(refreshed), ['/ws', '/ws/a', '/ws/a/e.txt'])
      assert.equal(await readDecoration(provider, '/ws/a'), undefined)
    })

    it('events within the batch delay: one refresh, each URI named once', async () => {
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

    it('a folder moved in as one event: counted whole', async () => {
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

    it('a deleted folder: its mark goes with it', async () => {
      fake.addFile('/ws/a/b/e.txt')
      const { provider } = await start()
      fake.remove('/ws/a/b')
      await waitForBatch(provider, [['delete', '/ws/a/b']])
      assert.equal(await readDecoration(provider, '/ws/a'), undefined)
    })
  })

  describe('manifest', () => {
    it('titles the settings with the display name: they sit right under its heading', () => {
      assert.equal(
        manifest.contributes.configuration.title,
        manifest.displayName
      )
    })
  })

  describe('logging', () => {
    it("logs to an Output channel of the extension's display name", async () => {
      await start()
      assert.equal(fake.channelList.length, 1)
      const channel = readChannel()
      assert.equal(channel.name, manifest.displayName)
      assert.deepEqual(channel.option, { log: true })
    })

    it('logs what the folder scan found', async () => {
      fake.addFile('/ws/a/one.txt')
      fake.addFile('/ws/a/two.txt')
      fake.addFile('/ws/full.txt', 'text')
      await start()
      assert.equal(readInfoLine(), message.output.line.folderScan(2, 3, 0))
    })

    it('logs a single empty file in the singular', async () => {
      fake.addFile('/ws/one.txt')
      await start()
      assert.equal(readInfoLine(), message.output.line.folderScan(1, 1, 0))
    })

    it('logs no scan with folder marks off', async () => {
      fake.set({ 'emptyFiles.folders': false })
      await start()
      assert.deepEqual(readLineList('info'), [])
    })

    it('logs a file system error to the channel, not the console', async () => {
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

    it('takes a file gone before it is asked about as no error', async () => {
      const { provider } = await start()
      await readDecoration(provider, '/ws/gone.txt')
      assert.deepEqual(readLineList('error'), [])
    })
  })

  describe('settings and workspace folders', () => {
    it('badgeStyle: refreshes every decoration, without rescanning', async () => {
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

    for (const [key, value] of indexSettingList) {
      it(`${key}: rescans, then refreshes every decoration`, async () => {
        const { provider } = await start()
        const listingCount = fake.countMap.readDirectory
        const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
        fake.change({ [key]: value })
        assert.equal(await refreshed, undefined)
        assert.ok(fake.countMap.readDirectory > listingCount)
      })
    }

    it('folders turned off, then on: the marks go, then come back', async () => {
      fake.addFile('/ws/a/e.txt')
      const { provider } = await start()

      const offRefreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
      fake.change({ 'emptyFiles.folders': false })
      await offRefreshed
      assert.equal(await readDecoration(provider, '/ws/a'), undefined)

      const onRefreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
      fake.change({ 'emptyFiles.folders': true })
      await onRefreshed
      assert.equal(
        (await readMark(provider, '/ws/a')).badge,
        message.badge.folder
      )
    })

    it("another extension's setting: nothing", async () => {
      const { provider } = await start()
      const readRefreshCount = countRefresh(provider)
      fake.change({ 'editor.fontSize': 14 })
      await waitForImmediate()
      assert.equal(readRefreshCount(), 0)
    })

    it('workspace folders added: rescans them', async () => {
      fake.addFile('/other/e.txt')
      const { provider } = await start()
      const refreshed = fake.waitForNext(provider.onDidChangeFileDecorations)
      fake.setFolderList(['/ws', '/other'])
      await refreshed
      assert.equal(
        (await readMark(provider, '/other')).badge,
        message.badge.folder
      )
    })
  })
})
