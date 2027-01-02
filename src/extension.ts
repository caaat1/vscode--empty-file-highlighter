import { format, types } from 'node:util'
import {
  type ConfigurationChangeEvent,
  EventEmitter,
  type ExtensionContext,
  type FileDecoration,
  type FileDecorationProvider,
  type FileSystemWatcher,
  type LogOutputChannel,
  type Uri,
  window,
  workspace,
} from 'vscode'

import { findFolderDecoration, readFileDecoration } from './decoration.ts'
import { isFileNotFound } from './emptiness.ts'
import { createEmptyItemView } from './emptyItemView.ts'
import { EmptyItemIndex } from './folderIndex.ts'
import { message } from './message.ts'
import {
  type ChangeKind,
  PendingBatch,
  type PendingChange,
  mergeUriList,
  readParentList,
} from './pendingBatch.ts'
import {
  isFolderMarkOn,
  isWhitespaceOnlyOn,
  settingSection,
} from './setting.ts'

type DecorationChange = Uri | Uri[] | undefined

type DecorationChangeEvent = EventEmitter<DecorationChange>['event']

type DetachedTask = () => Promise<undefined>

const batchDelayMs = 100

const indexSettingList = [
  'emptyFiles.folders',
  'emptyFiles.whitespaceOnly',
  'files.exclude',
  'search.exclude',
] as const

const watchGlob = '**/*'

function logError(log: Readonly<LogOutputChannel>, error: unknown): void {
  if (types.isNativeError(error)) {
    log.error(error)
  } else {
    log.error(format('%s', error))
  }
}

class EmptyFileDecorationProvider implements FileDecorationProvider {
  readonly #changeEmitter = new EventEmitter<DecorationChange>()

  readonly #index: Readonly<EmptyItemIndex>

  readonly #indexEmitter = new EventEmitter<undefined>()

  readonly #log: Readonly<LogOutputChannel>

  readonly #pendingBatch = new PendingBatch()

  readonly #taskEmitter = new EventEmitter<DetachedTask>()

  #timer: ReturnType<typeof setTimeout> | undefined = undefined

  public constructor(
    log: Readonly<LogOutputChannel>,
    index: Readonly<EmptyItemIndex>
  ) {
    this.#log = log
    this.#index = index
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

  public get onDidChangeIndex(): EventEmitter<undefined>['event'] {
    return this.#indexEmitter.event
  }

  public dispose(): void {
    clearTimeout(this.#timer)
    this.#pendingBatch.clear()
    this.#index.clear()
    this.#changeEmitter.dispose()
    this.#indexEmitter.dispose()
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

  public schedule(uri: Readonly<Uri>, kind: ChangeKind): void {
    this.#pendingBatch.add(uri, kind)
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
    return findFolderDecoration(uri, this.#index)
  }

  async #flush(): Promise<undefined> {
    const changeList = this.#pendingBatch.take()
    const folderList = await this.#updateIndex(changeList)
    this.refresh(
      mergeUriList([...changeList.map(({ uri }) => uri), ...folderList])
    )
    if (folderList.length > 0) {
      this.#indexEmitter.fire(undefined)
    }
  }

  async #rebuildIndex(): Promise<undefined> {
    if (isFolderMarkOn()) {
      await this.#scanWorkspace()
    } else {
      this.#index.clear()
    }
    this.refresh()
    this.#indexEmitter.fire(undefined)
  }

  async #scanWorkspace(): Promise<undefined> {
    const started = Date.now()
    const scan = await this.#index.rebuild(isWhitespaceOnlyOn())
    if (scan === undefined) {
      return
    }
    const { count, scannedCount } = scan
    const durationMs = Date.now() - started
    this.#log.info(
      message.output.line.folderScan(count, scannedCount, durationMs)
    )
  }

  async #updateIndex(changeList: readonly PendingChange[]): Promise<Uri[]> {
    if (!isFolderMarkOn()) {
      return []
    }
    const itemFolderList = await Promise.all(
      changeList.map(async ({ isCreated, uri }) => {
        try {
          return await this.#index.update(uri, isCreated)
        } catch (error) {
          logError(this.#log, error)
          return []
        }
      })
    )
    const parentFolderList = await Promise.all(
      readParentList(changeList).map(
        async (folder) => await this.#index.updateFolder(folder)
      )
    )
    return [...itemFolderList, ...parentFolderList].flat()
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
    provider.schedule(uri, 'create')
  })
  watcher.onDidChange((uri) => {
    provider.schedule(uri, 'change')
  })
  watcher.onDidDelete((uri) => {
    provider.schedule(uri, 'delete')
  })
  return watcher
}

function activate(context: ExtensionContext): void {
  const log = window.createOutputChannel(message.output.name, { log: true })
  const index = new EmptyItemIndex()
  const provider = new EmptyFileDecorationProvider(log, index)
  context.subscriptions.push(
    log,
    window.registerFileDecorationProvider(provider),
    provider,
    ...createEmptyItemView(index, provider.onDidChangeIndex),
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
