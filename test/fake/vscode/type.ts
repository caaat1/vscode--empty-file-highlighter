import type { TreeItem } from './treeItem.ts'
import type { Uri } from './uri.ts'

type FakeDisposable = Readonly<{ dispose: () => void }>

type FakeListener<T_Value> = (value: T_Value) => unknown

type FakeEvent<T_Value> = (listener: FakeListener<T_Value>) => FakeDisposable

type FakeEntry = Readonly<{ byteList: Uint8Array; type: number }>

type FakeConfigChangeEvent = Readonly<{
  affectsConfiguration: (section: string) => boolean
}>

type FakeOutputValue = Readonly<Error> | string

type FakeOutputLine = Readonly<{ level: string; value: FakeOutputValue }>

type FakeOutputWriter = (value: FakeOutputValue) => void

type FakeOutputChannel = Readonly<{
  debug: FakeOutputWriter
  dispose: () => void
  error: FakeOutputWriter
  info: FakeOutputWriter
  lineList: readonly FakeOutputLine[]
  name: string
  option: unknown
  trace: FakeOutputWriter
  warn: FakeOutputWriter
}>

type FakeSetting = boolean | number | object | string | null | undefined

type FakeTreeDataProvider = Readonly<{
  getChildren: (parent?: unknown) => readonly unknown[]
  getTreeItem: (element: unknown) => TreeItem
}>

type FakeTreeViewOption = Readonly<{ treeDataProvider: FakeTreeDataProvider }>

type FakeWatcherKind = 'change' | 'create' | 'delete'

type FakeWatcher = Readonly<{
  dispose: () => void
  emit: (kind: FakeWatcherKind, uri: Readonly<Uri>) => void
  glob: string
  onDidChange: FakeEvent<Readonly<Uri>>
  onDidCreate: FakeEvent<Readonly<Uri>>
  onDidDelete: FakeEvent<Readonly<Uri>>
}>

type FakeWorkspaceFolder = Readonly<{
  index: number
  name: string
  uri: Readonly<Uri>
}>

export type {
  FakeConfigChangeEvent,
  FakeDisposable,
  FakeEntry,
  FakeEvent,
  FakeListener,
  FakeOutputChannel,
  FakeOutputLine,
  FakeOutputValue,
  FakeOutputWriter,
  FakeSetting,
  FakeTreeDataProvider,
  FakeTreeViewOption,
  FakeWatcher,
  FakeWatcherKind,
  FakeWorkspaceFolder,
}
