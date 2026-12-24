import { format } from 'node:util'
import {
  type ConfigurationChangeEvent,
  EventEmitter,
  type ExtensionContext,
  FileDecoration,
  type FileDecorationProvider,
  type FileSystemWatcher,
  type LogOutputChannel,
  type Uri,
  window,
  workspace,
} from 'vscode'

import { type Emptiness, isFileNotFound, readEmptiness } from './emptiness.ts'
import { isFile } from './fileType.ts'
import { EmptyFileIndex } from './folderIndex.ts'
import { message } from './message.ts'
import {
  isFolderMarkOn,
  isWhitespaceOnlyOn,
  readBadgeStyle,
  settingSection,
} from './setting.ts'

type DecorationChange = Uri | Uri[] | undefined

type DecorationChangeEvent = EventEmitter<DecorationChange>['event']

type PendingChange = Readonly<{ isCreated: boolean; uri: Readonly<Uri> }>

type DetachedTask = () => Promise<undefined>

const batchDelayMs = 100

const indexSettingList = [
  'emptyFiles.folders',
  'emptyFiles.whitespaceOnly',
  'files.exclude',
  'search.exclude',
] as const

const watchGlob = '**/*'

function describeFile(emptiness: Emptiness, size: number): string {
  if (emptiness === 'empty') {
    return message.tooltip.fileEmpty
  }
  return message.tooltip.fileWhitespace(size)
}

function describeFolder(count: number): string {
  if (isWhitespaceOnlyOn()) {
    return message.tooltip.folderEmptyOrWhitespace(count)
  }
  return message.tooltip.folderEmpty(count)
}

function createBadge(text: string, tooltip: string): FileDecoration {
  const decoration = new FileDecoration(text, tooltip)
  decoration.propagate = false
  return decoration
}

function logError(log: Readonly<LogOutputChannel>, error: unknown): void {
  if (Error.isError(error)) {
    log.error(error)
  } else {
    log.error(format('%s', error))
  }
}

async function readFileDecoration(
  uri: Readonly<Uri>
): Promise<FileDecoration | undefined> {
  const { size, type } = await workspace.fs.stat(uri)
  if (!isFile(type)) {
    return undefined
  }
  const emptiness = await readEmptiness(uri, size, isWhitespaceOnlyOn())
  if (emptiness === undefined) {
    return undefined
  }
  return createBadge(readBadgeStyle(), describeFile(emptiness, size))
}

class EmptyFileDecorationProvider implements FileDecorationProvider {
  readonly #changeEmitter = new EventEmitter<DecorationChange>()

  readonly #index = new EmptyFileIndex()

  readonly #log: Readonly<LogOutputChannel>

  readonly #pendingMap = new Map<string, PendingChange>()

  readonly #taskEmitter = new EventEmitter<DetachedTask>()

  #timer: ReturnType<typeof setTimeout> | undefined = undefined

  public constructor(log: Readonly<LogOutputChannel>) {
    this.#log = log
    this.#taskEmitter.event(async (task) => {
      try {
        await task()
      } catch (error) {
        logError(this.#log, error)
      }
    })
  }

  public get onDidChangeFileDecorations(): DecorationChangeEvent {
    return this.#changeEmitter.event
  }

  public dispose(): void {
    clearTimeout(this.#timer)
    this.#pendingMap.clear()
    this.#index.clear()
    this.#changeEmitter.dispose()
    this.#taskEmitter.dispose()
  }

  public async provideFileDecoration(
    uri: Readonly<Uri>
  ): Promise<FileDecoration | undefined> {
    if (workspace.fs.isWritableFileSystem(uri.scheme) === undefined) {
      return undefined
    }
    try {
      return await this.#findDecoration(uri)
    } catch (error) {
      if (!isFileNotFound(error)) {
        logError(this.#log, error)
      }
      return undefined
    }
  }

  public refresh(uriList?: readonly Readonly<Uri>[]): void {
    this.#changeEmitter.fire(uriList?.slice())
  }

  public requestRebuild(): void {
    this.#taskEmitter.fire(async () => {
      await this.#rebuildIndex()
    })
  }

  public schedule(uri: Readonly<Uri>, isCreated: boolean): void {
    const key = uri.toString()
    const wasCreated = this.#pendingMap.get(key)?.isCreated ?? false
    this.#pendingMap.set(key, { isCreated: isCreated || wasCreated, uri })
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      this.#taskEmitter.fire(async () => {
        await this.#flush()
      })
    }, batchDelayMs)
  }

  async #findDecoration(
    uri: Readonly<Uri>
  ): Promise<FileDecoration | undefined> {
    return this.#findFolderDecoration(uri) ?? (await readFileDecoration(uri))
  }

  #findFolderDecoration(uri: Readonly<Uri>): FileDecoration | undefined {
    if (!isFolderMarkOn()) {
      return undefined
    }
    const count = this.#index.countUnder(uri)
    if (count === 0) {
      return undefined
    }
    return createBadge(message.badge.folder, describeFolder(count))
  }

  async #flush(): Promise<undefined> {
    const changeList = this.#pendingMap.values().toArray()
    this.#pendingMap.clear()
    const folderList = await this.#updateIndex(changeList)
    const uriMap = new Map(
      [...changeList.map(({ uri }) => uri), ...folderList].map((uri) => [
        uri.toString(),
        uri,
      ])
    )
    this.refresh(uriMap.values().toArray())
  }

  async #rebuildIndex(): Promise<undefined> {
    if (isFolderMarkOn()) {
      await this.#scanWorkspace()
    } else {
      this.#index.clear()
    }
    this.refresh()
  }

  async #scanWorkspace(): Promise<undefined> {
    const started = Date.now()
    const scan = await this.#index.rebuild(isWhitespaceOnlyOn())
    if (scan === undefined) {
      return
    }
    const { emptyCount, scannedCount } = scan
    const durationMs = Date.now() - started
    this.#log.info(
      message.output.line.folderScan(emptyCount, scannedCount, durationMs)
    )
  }

  async #updateIndex(changeList: readonly PendingChange[]): Promise<Uri[]> {
    if (!isFolderMarkOn()) {
      return []
    }
    const folderListList = await Promise.all(
      changeList.map(async ({ isCreated, uri }) => {
        try {
          return await this.#index.update(uri, isCreated)
        } catch (error) {
          logError(this.#log, error)
          return []
        }
      })
    )
    return folderListList.flat()
  }
}

function handleSettingChange(
  provider: Readonly<EmptyFileDecorationProvider>,
  event: Readonly<ConfigurationChangeEvent>
): void {
  if (indexSettingList.some((key) => event.affectsConfiguration(key))) {
    provider.requestRebuild()
  } else if (event.affectsConfiguration(settingSection)) {
    provider.refresh()
  }
}

function watchFile(
  provider: Readonly<EmptyFileDecorationProvider>
): FileSystemWatcher {
  const watcher = workspace.createFileSystemWatcher(watchGlob)
  watcher.onDidCreate((uri) => {
    provider.schedule(uri, true)
  })
  watcher.onDidChange((uri) => {
    provider.schedule(uri, false)
  })
  watcher.onDidDelete((uri) => {
    provider.schedule(uri, false)
  })
  return watcher
}

function activate(context: ExtensionContext): void {
  const log = window.createOutputChannel(message.output.name, { log: true })
  const provider = new EmptyFileDecorationProvider(log)
  context.subscriptions.push(
    log,
    window.registerFileDecorationProvider(provider),
    provider,
    watchFile(provider),
    workspace.onDidChangeConfiguration((event) => {
      handleSettingChange(provider, event)
    }),
    workspace.onDidChangeWorkspaceFolders(() => {
      provider.requestRebuild()
    })
  )
  provider.requestRebuild()
}

export { EmptyFileDecorationProvider, activate, batchDelayMs }
