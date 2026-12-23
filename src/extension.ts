import {
  type ConfigurationChangeEvent,
  type Event,
  EventEmitter,
  type ExtensionContext,
  FileDecoration,
  type FileDecorationProvider,
  FileType,
  type LogOutputChannel,
  type Uri,
  window,
  workspace,
} from 'vscode'

import { type Emptiness, isFileNotFound, readEmptiness } from './emptiness.ts'
import { EmptyFileIndex } from './folderIndex.ts'
import { message } from './message.ts'
import {
  isFolderMarkOn,
  isWhitespaceOnlyOn,
  readBadgeStyle,
  settingSection,
} from './setting.ts'

type DecorationChange = Uri | Uri[] | undefined

type PendingChange = Readonly<{ created: boolean; uri: Uri }>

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
  log.error(error instanceof Error ? error : String(error))
}

class EmptyFileDecorationProvider implements FileDecorationProvider {
  readonly #changeEmitter = new EventEmitter<DecorationChange>()

  readonly #index = new EmptyFileIndex()

  readonly #log: Readonly<LogOutputChannel>

  readonly #pendingMap = new Map<string, PendingChange>()

  #timer: ReturnType<typeof setTimeout> | undefined = undefined

  public constructor(log: Readonly<LogOutputChannel>) {
    this.#log = log
  }

  public get onDidChangeFileDecorations(): Event<DecorationChange> {
    return this.#changeEmitter.event
  }

  public dispose(): void {
    clearTimeout(this.#timer)
    this.#pendingMap.clear()
    this.#index.clear()
    this.#changeEmitter.dispose()
  }

  public async provideFileDecoration(
    uri: Readonly<Uri>
  ): Promise<FileDecoration | undefined> {
    if (workspace.fs.isWritableFileSystem(uri.scheme) === undefined) {
      return undefined
    }
    const count = isFolderMarkOn() ? this.#index.countUnder(uri) : 0
    if (count > 0) {
      return createBadge(message.badge.folder, describeFolder(count))
    }
    try {
      const stat = await workspace.fs.stat(uri)
      if ((stat.type & FileType.File) === 0) {
        return undefined
      }
      const emptiness = await readEmptiness(
        uri,
        stat.size,
        isWhitespaceOnlyOn()
      )
      if (emptiness === undefined) {
        return undefined
      }
      return createBadge(readBadgeStyle(), describeFile(emptiness, stat.size))
    } catch (error) {
      if (!isFileNotFound(error)) {
        logError(this.#log, error)
      }
      return undefined
    }
  }

  public async rebuildIndex(): Promise<undefined> {
    if (isFolderMarkOn()) {
      const started = Date.now()
      const scan = await this.#index.rebuild(isWhitespaceOnlyOn())
      if (scan !== undefined) {
        this.#log.info(
          message.output.line.folderScan(
            scan.emptyCount,
            scan.scannedCount,
            Date.now() - started
          )
        )
      }
    } else {
      this.#index.clear()
    }
    this.refresh()
  }

  public refresh(uriList?: Uri[]): void {
    this.#changeEmitter.fire(uriList)
  }

  public schedule(uri: Uri, created: boolean): void {
    const key = uri.toString()
    const earlier = this.#pendingMap.get(key)
    this.#pendingMap.set(key, {
      created: created || (earlier?.created ?? false),
      uri,
    })
    clearTimeout(this.#timer)
    this.#timer = setTimeout(() => {
      this.#timer = undefined
      this.#flush().catch((error: unknown) => {
        logError(this.#log, error)
      })
    }, batchDelayMs)
  }

  async #flush(): Promise<undefined> {
    const changeList = [...this.#pendingMap.values()]
    this.#pendingMap.clear()
    const uriMap = new Map(
      changeList.map((change) => [change.uri.toString(), change.uri])
    )
    if (isFolderMarkOn()) {
      const folderListList = await Promise.all(
        changeList.map(async (change) => {
          try {
            return await this.#index.update(change.uri, change.created)
          } catch (error) {
            logError(this.#log, error)
            return []
          }
        })
      )
      for (const folder of folderListList.flat()) {
        uriMap.set(folder.toString(), folder)
      }
    }
    this.refresh([...uriMap.values()])
  }
}

function listenToSetting(
  provider: Readonly<EmptyFileDecorationProvider>,
  log: Readonly<LogOutputChannel>
): (event: Readonly<ConfigurationChangeEvent>) => void {
  return (event) => {
    if (indexSettingList.some((key) => event.affectsConfiguration(key))) {
      provider.rebuildIndex().catch((error: unknown) => {
        logError(log, error)
      })
    } else if (event.affectsConfiguration(settingSection)) {
      provider.refresh()
    }
  }
}

function activate(context: ExtensionContext): void {
  const log = window.createOutputChannel(message.output.name, { log: true })
  const provider = new EmptyFileDecorationProvider(log)
  context.subscriptions.push(
    log,
    window.registerFileDecorationProvider(provider),
    provider
  )
  provider.rebuildIndex().catch((error: unknown) => {
    logError(log, error)
  })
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
  context.subscriptions.push(
    workspace.onDidChangeConfiguration(listenToSetting(provider, log)),
    workspace.onDidChangeWorkspaceFolders(() => {
      provider.rebuildIndex().catch((error: unknown) => {
        logError(log, error)
      })
    }),
    watcher
  )
}

export { EmptyFileDecorationProvider, activate, batchDelayMs }
