import path from 'node:path'
import type { ExtensionContext } from 'vscode'

import { fileType } from './fileType.ts'
import { FakeState } from './state.ts'
import type { FakeTreeView } from './treeView.ts'
import type {
  FakeDisposable,
  FakeEvent,
  FakeListener,
  FakeOutputChannel,
  FakeSetting,
  FakeWatcher,
  FakeWatcherKind,
} from './type.ts'
import { Uri } from './uri.ts'

type FakeFolderOption = Readonly<{ isLink?: boolean }>

type FakeSettingMap = Readonly<Record<string, unknown>>

function isExtensionContext(value: object): value is ExtensionContext {
  return 'subscriptions' in value
}

function createContext(): ExtensionContext {
  const context: object = { subscriptions: [] }
  if (!isExtensionContext(context)) {
    throw new TypeError('The fake context lacks its subscriptions.')
  }
  return context
}

function setFolder(folderPath: string, type: number): void {
  FakeState.current.entryMap.set(folderPath, {
    byteList: new Uint8Array(),
    type,
  })
}

function addFolder(
  folderPath: string,
  { isLink = false }: FakeFolderOption = {}
): void {
  if (folderPath === '/') {
    return
  }
  const isNew = !FakeState.current.entryMap.has(folderPath)
  if (isNew) {
    addFolder(path.posix.dirname(folderPath))
  }
  if (isLink) {
    setFolder(folderPath, fileType.Directory + fileType.SymbolicLink)
  } else if (isNew) {
    setFolder(folderPath, fileType.Directory)
  }
}

function addFile(
  filePath: string,
  content: readonly number[] | string = ''
): void {
  addFolder(path.posix.dirname(filePath))
  FakeState.current.entryMap.set(filePath, {
    byteList: new Uint8Array(Buffer.from(content)),
    type: fileType.File,
  })
}

function remove(filePath: string): void {
  for (const key of FakeState.current.entryMap.keys()) {
    if (key === filePath || key.startsWith(`${filePath}/`)) {
      FakeState.current.entryMap.delete(key)
    }
  }
}

function isSetting(value: unknown): value is FakeSetting {
  return !['bigint', 'function', 'symbol'].includes(typeof value)
}

function setSetting(settingMap: FakeSettingMap): void {
  for (const [key, value] of Object.entries(settingMap)) {
    if (!isSetting(value)) {
      throw new TypeError(`${key}: no setting holds a ${typeof value}`)
    }
    FakeState.current.settingMap.set(key, value)
  }
}

function changeSetting(settingMap: FakeSettingMap): void {
  setSetting(settingMap)
  const keyList = Object.keys(settingMap)
  FakeState.current.configListenerRegistry.notify({
    affectsConfiguration: (section): boolean =>
      keyList.some((key) => key === section || key.startsWith(`${section}.`)),
  })
}

function setFolderList(pathList: readonly string[]): void {
  FakeState.current.folderMap.clear()
  for (const [index, folderPath] of pathList.entries()) {
    addFolder(folderPath)
    FakeState.current.folderMap.set(folderPath, {
      index,
      name: path.posix.basename(folderPath),
      uri: Uri.file(folderPath),
    })
  }
  FakeState.current.folderListenerRegistry.notify({ added: [], removed: [] })
}

function emit(kind: FakeWatcherKind, filePath: string): void {
  for (const watcher of FakeState.current.watcherRegistry.itemList) {
    watcher.emit(kind, Uri.file(filePath))
  }
}

function fail(filePath: string, code: string): void {
  FakeState.current.failureMap.set(filePath, code)
}

function onStat(listener: FakeListener<string>): FakeDisposable {
  return FakeState.current.statListenerRegistry.register(listener)
}

function reset(): void {
  FakeState.reset()
  setFolderList(['/ws'])
}

async function waitForNext(event: FakeEvent<unknown>): Promise<unknown> {
  const { promise, resolve } = Promise.withResolvers()
  const subscription = event(resolve)
  const value = await promise
  subscription.dispose()
  return value
}

async function waitForFirst(event: FakeEvent<unknown>): Promise<unknown> {
  const firedList = FakeState.current.firedListMap.get(event) ?? []
  if (firedList.length > 0) {
    return firedList.at(0)
  }
  return await waitForNext(event)
}

const fake = {
  addFile,
  addFolder,
  change: changeSetting,
  get channelList(): readonly FakeOutputChannel[] {
    return FakeState.current.channelRegistry.itemList
  },
  get countMap(): typeof FakeState.current.counter.countMap {
    return FakeState.current.counter.countMap
  },
  createContext,
  emit,
  fail,
  get listenerCount(): number {
    return (
      FakeState.current.configListenerRegistry.itemList.length +
      FakeState.current.folderListenerRegistry.itemList.length
    )
  },
  onStat,
  get providerList(): readonly unknown[] {
    return FakeState.current.providerRegistry.itemList
  },
  remove,
  reset,
  set: setSetting,
  setFolderList,
  get treeViewList(): readonly FakeTreeView[] {
    return FakeState.current.treeViewRegistry.itemList
  },
  waitForFirst,
  waitForNext,
  get watcherList(): readonly FakeWatcher[] {
    return FakeState.current.watcherRegistry.itemList
  },
}

export { fake }
