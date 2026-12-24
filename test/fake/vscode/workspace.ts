import path from 'node:path'

import { fileSystem } from './fileSystem.ts'
import { FakeState } from './state.ts'
import type {
  FakeConfigChangeEvent,
  FakeDisposable,
  FakeListener,
  FakeSetting,
  FakeWorkspaceFolder,
} from './type.ts'
import type { Uri } from './uri.ts'
import { createFileSystemWatcher } from './watcher.ts'

type FakeConfig = Readonly<{
  get: (key: string, fallback?: FakeSetting) => FakeSetting
}>

function getWorkspaceFolder(
  uri: Readonly<Uri>
): FakeWorkspaceFolder | undefined {
  return FakeState.current.folderMap
    .values()
    .find(
      (folder) =>
        folder.uri.scheme === uri.scheme &&
        (uri.path === folder.uri.path ||
          uri.path.startsWith(`${folder.uri.path}/`))
    )
}

function asRelativePath(uri: Readonly<Uri>): string {
  const folder = getWorkspaceFolder(uri)
  if (folder === undefined) {
    return uri.path
  }
  return path.posix.relative(folder.uri.path, uri.path)
}

function getConfig(section: string): FakeConfig {
  return {
    get: (key, fallback): FakeSetting => {
      const value = FakeState.current.settingMap.get(`${section}.${key}`)
      if (value === undefined) {
        return fallback
      }
      return value
    },
  }
}

function onDidChangeConfig(
  listener: FakeListener<FakeConfigChangeEvent>
): FakeDisposable {
  return FakeState.current.configListenerRegistry.register(listener)
}

function onDidChangeWorkspaceFolders(
  listener: FakeListener<unknown>
): FakeDisposable {
  return FakeState.current.folderListenerRegistry.register(listener)
}

const workspace = {
  asRelativePath,
  createFileSystemWatcher,
  fs: fileSystem,
  getConfiguration: getConfig,
  getWorkspaceFolder,
  onDidChangeConfiguration: onDidChangeConfig,
  onDidChangeWorkspaceFolders,
  get workspaceFolders(): readonly FakeWorkspaceFolder[] | undefined {
    if (FakeState.current.folderMap.size === 0) {
      return undefined
    }
    return FakeState.current.folderMap.values().toArray()
  },
}

export { workspace }
