import path from 'node:path'
import type { ExtensionContext } from 'vscode'

type FakeDisposable = Readonly<{ dispose: () => void }>

type FakeListener<T_Value> = (value: T_Value) => unknown

type FakeEvent<T_Value> = (listener: FakeListener<T_Value>) => FakeDisposable

type FakeEntry = Readonly<{ byteList: Uint8Array; type: number }>

type FakeFileStat = Readonly<{
  ctime: number
  mtime: number
  size: number
  type: number
}>

type FakeUriChange = Readonly<{ path?: string; scheme?: string }>

type FakeConfig = Readonly<{
  get: (key: string, fallback?: unknown) => unknown
}>

type FakeConfigChangeEvent = Readonly<{
  affectsConfiguration: (section: string) => boolean
}>

type FakeOutputValue = Error | string

type FakeOutputLine = Readonly<{ level: string; value: FakeOutputValue }>

type FakeOutputChannel = Readonly<{
  debug: (value: FakeOutputValue) => void
  dispose: () => void
  error: (value: FakeOutputValue) => void
  info: (value: FakeOutputValue) => void
  lineList: FakeOutputLine[]
  name: string
  option: unknown
  trace: (value: FakeOutputValue) => void
  warn: (value: FakeOutputValue) => void
}>

type FakeWatcherKind = 'change' | 'create' | 'delete'

type FakeWatcher = Readonly<{
  dispose: () => void
  glob: string
  handlerMap: ReadonlyMap<FakeWatcherKind, Set<FakeListener<Uri>>>
  onDidChange: FakeEvent<Uri>
  onDidCreate: FakeEvent<Uri>
  onDidDelete: FakeEvent<Uri>
}>

type FakeWorkspaceFolder = Readonly<{ index: number; name: string; uri: Uri }>

type FakeCountMap = {
  inFlight: number
  maxInFlight: number
  readDirectory: number
  readFile: number
  stat: number
}

type FakeFolderOption = Readonly<{ link?: boolean }>

type FakeState = {
  channelSet: Set<FakeOutputChannel>
  configurationListenerSet: Set<FakeListener<FakeConfigChangeEvent>>
  countMap: FakeCountMap
  entryMap: Map<string, FakeEntry>
  failureMap: Map<string, string>
  folderList: FakeWorkspaceFolder[]
  folderListenerSet: Set<FakeListener<unknown>>
  providerSet: Set<unknown>
  settingMap: Map<string, unknown>
  statListenerSet: Set<FakeListener<string>>
  watcherSet: Set<FakeWatcher>
}

const FileType = {
  Directory: 2,
  File: 1,
  SymbolicLink: 64,
  Unknown: 0,
} as const

const outputLevelList = ['trace', 'debug', 'info', 'warn', 'error'] as const

class Uri {
  public readonly path: string

  public readonly scheme: string

  public constructor(scheme: string, filePath: string) {
    this.scheme = scheme
    this.path = filePath
  }

  public static file(filePath: string): Uri {
    return new Uri('file', filePath)
  }

  public static joinPath(base: Readonly<Uri>, ...segmentList: string[]): Uri {
    return base.with({ path: path.posix.join(base.path, ...segmentList) })
  }

  public static parse(value: string): Uri {
    const separator = value.indexOf('://')
    return new Uri(value.slice(0, separator), value.slice(separator + 3))
  }

  public toString(): string {
    return `${this.scheme}://${this.path}`
  }

  public with(change: FakeUriChange): Uri {
    return new Uri(change.scheme ?? this.scheme, change.path ?? this.path)
  }
}

class FileSystemError extends Error {
  public readonly code: string

  public constructor(text: string, code = 'Unknown') {
    super(text)
    this.code = code
  }

  public static FileNotFound(uri: Readonly<Uri>): FileSystemError {
    return new FileSystemError(
      `File not found: ${uri.toString()}`,
      'FileNotFound'
    )
  }
}

const firedListByEvent = new WeakMap<object, unknown[]>()

class EventEmitter<T_Value> {
  public readonly event: FakeEvent<T_Value>

  readonly #firedList: T_Value[] = []

  readonly #listenerSet = new Set<FakeListener<T_Value>>()

  public constructor() {
    this.event = (listener) => {
      this.#listenerSet.add(listener)
      return {
        dispose: (): void => {
          this.#listenerSet.delete(listener)
        },
      }
    }
    firedListByEvent.set(this.event, this.#firedList)
  }

  public dispose(): void {
    this.#listenerSet.clear()
  }

  public fire(value: T_Value): void {
    this.#firedList.push(value)
    for (const listener of [...this.#listenerSet]) {
      listener(value)
    }
  }
}

class FileDecoration {
  public readonly badge: string | undefined

  public readonly color: unknown

  public propagate = false

  public readonly tooltip: string | undefined

  public constructor(badge?: string, tooltip?: string, color?: unknown) {
    this.badge = badge
    this.tooltip = tooltip
    this.color = color
  }
}

function createState(): FakeState {
  return {
    channelSet: new Set(),
    configurationListenerSet: new Set(),
    countMap: {
      inFlight: 0,
      maxInFlight: 0,
      readDirectory: 0,
      readFile: 0,
      stat: 0,
    },
    entryMap: new Map(),
    failureMap: new Map(),
    folderList: [],
    folderListenerSet: new Set(),
    providerSet: new Set(),
    settingMap: new Map(),
    statListenerSet: new Set(),
    watcherSet: new Set(),
  }
}

let state = createState()

function subscribe<T_Item>(set: Set<T_Item>, item: T_Item): FakeDisposable {
  set.add(item)
  return {
    dispose: (): void => {
      set.delete(item)
    },
  }
}

function readEntry(uri: Readonly<Uri>): FakeEntry {
  const failure = state.failureMap.get(uri.path)
  if (failure !== undefined) {
    throw new FileSystemError(`Failing: ${uri.toString()}`, failure)
  }
  const entry = state.entryMap.get(uri.path)
  if (entry === undefined) {
    throw FileSystemError.FileNotFound(uri)
  }
  return entry
}

async function runInFlight<T_Result>(call: () => T_Result): Promise<T_Result> {
  state.countMap.inFlight += 1
  state.countMap.maxInFlight = Math.max(
    state.countMap.maxInFlight,
    state.countMap.inFlight
  )
  try {
    await Promise.resolve()
    return call()
  } finally {
    state.countMap.inFlight -= 1
  }
}

function findFolder(uri: Readonly<Uri>): FakeWorkspaceFolder | undefined {
  return state.folderList.find(
    (folder) =>
      folder.uri.scheme === uri.scheme &&
      (uri.path === folder.uri.path ||
        uri.path.startsWith(`${folder.uri.path}/`))
  )
}

function createChangeEvent(keyList: readonly string[]): FakeConfigChangeEvent {
  return {
    affectsConfiguration: (section): boolean =>
      keyList.some((key) => key === section || key.startsWith(`${section}.`)),
  }
}

function hasType(entry: FakeEntry, type: number): boolean {
  return (entry.type & type) !== 0
}

function createWatcher(glob: string): FakeWatcher {
  const handlerMap = new Map<FakeWatcherKind, Set<FakeListener<Uri>>>([
    ['change', new Set()],
    ['create', new Set()],
    ['delete', new Set()],
  ])
  const listenTo =
    (kind: FakeWatcherKind): FakeEvent<Uri> =>
    (listener) =>
      subscribe(handlerMap.get(kind) ?? new Set(), listener)
  const watcher: FakeWatcher = {
    dispose: (): void => {
      state.watcherSet.delete(watcher)
    },
    glob,
    handlerMap,
    onDidChange: listenTo('change'),
    onDidCreate: listenTo('create'),
    onDidDelete: listenTo('delete'),
  }
  state.watcherSet.add(watcher)
  return watcher
}

function createOutputChannel(name: string, option: unknown): FakeOutputChannel {
  const lineList: FakeOutputLine[] = []
  const write =
    (level: (typeof outputLevelList)[number]) =>
    (value: FakeOutputValue): void => {
      lineList.push({ level, value })
    }
  const channel: FakeOutputChannel = {
    debug: write('debug'),
    dispose: (): void => {
      state.channelSet.delete(channel)
    },
    error: write('error'),
    info: write('info'),
    lineList,
    name,
    option,
    trace: write('trace'),
    warn: write('warn'),
  }
  state.channelSet.add(channel)
  return channel
}

const workspace = {
  asRelativePath(uri: Readonly<Uri>): string {
    const folder = findFolder(uri)
    if (folder === undefined) {
      return uri.path
    }
    return path.posix.relative(folder.uri.path, uri.path)
  },
  createFileSystemWatcher: createWatcher,
  fs: {
    isWritableFileSystem: (scheme: string): boolean | undefined =>
      scheme === 'file' ? true : undefined,
    async readDirectory(uri: Readonly<Uri>): Promise<[string, number][]> {
      state.countMap.readDirectory += 1
      const entry = readEntry(uri)
      if (!hasType(entry, FileType.Directory)) {
        throw new FileSystemError(
          `Not a folder: ${uri.toString()}`,
          'FileNotADirectory'
        )
      }
      await Promise.resolve()
      return [...state.entryMap]
        .filter(
          ([entryPath]) =>
            entryPath !== uri.path && path.posix.dirname(entryPath) === uri.path
        )
        .map(([entryPath, child]) => [
          path.posix.basename(entryPath),
          child.type,
        ])
    },
    async readFile(uri: Readonly<Uri>): Promise<Uint8Array> {
      state.countMap.readFile += 1
      return await runInFlight(() => {
        const entry = readEntry(uri)
        if (!hasType(entry, FileType.File)) {
          throw new FileSystemError(
            `Not a file: ${uri.toString()}`,
            'FileIsADirectory'
          )
        }
        return entry.byteList
      })
    },
    async stat(uri: Readonly<Uri>): Promise<FakeFileStat> {
      state.countMap.stat += 1
      for (const listener of [...state.statListenerSet]) {
        listener(uri.path)
      }
      return await runInFlight(() => {
        const entry = readEntry(uri)
        return {
          ctime: 0,
          mtime: 0,
          size: entry.byteList.length,
          type: entry.type,
        }
      })
    },
  },
  getConfiguration(section: string): FakeConfig {
    return {
      get: (key, fallback): unknown => {
        const value = state.settingMap.get(`${section}.${key}`)
        return value === undefined ? fallback : value
      },
    }
  },
  getWorkspaceFolder: findFolder,
  onDidChangeConfiguration: (
    listener: FakeListener<FakeConfigChangeEvent>
  ): FakeDisposable => subscribe(state.configurationListenerSet, listener),
  onDidChangeWorkspaceFolders: (
    listener: FakeListener<unknown>
  ): FakeDisposable => subscribe(state.folderListenerSet, listener),
  get workspaceFolders(): FakeWorkspaceFolder[] | undefined {
    return state.folderList.length > 0 ? [...state.folderList] : undefined
  },
}

const window = {
  createOutputChannel,
  registerFileDecorationProvider: (provider: unknown): FakeDisposable =>
    subscribe(state.providerSet, provider),
}

function isExtensionContext(value: unknown): value is ExtensionContext {
  return typeof value === 'object' && value !== null && 'subscriptions' in value
}

function addFolder(folderPath: string, option: FakeFolderOption = {}): void {
  if (folderPath !== '/' && !state.entryMap.has(folderPath)) {
    addFolder(path.posix.dirname(folderPath))
  }
  const isLink = option.link ?? false
  const type = isLink
    ? FileType.Directory | FileType.SymbolicLink
    : FileType.Directory
  if (folderPath !== '/' && (isLink || !state.entryMap.has(folderPath))) {
    state.entryMap.set(folderPath, { byteList: new Uint8Array(), type })
  }
}

function setFolderList(pathList: readonly string[]): void {
  const hadListener = state.folderListenerSet.size > 0
  state.folderList = pathList.map((folderPath, index) => {
    addFolder(folderPath)
    return {
      index,
      name: path.posix.basename(folderPath),
      uri: Uri.file(folderPath),
    }
  })
  if (hadListener) {
    for (const listener of [...state.folderListenerSet]) {
      listener({ added: [], removed: [] })
    }
  }
}

function setSetting(settingMap: Readonly<Record<string, unknown>>): void {
  for (const [key, value] of Object.entries(settingMap)) {
    if (value === undefined) {
      state.settingMap.delete(key)
    } else {
      state.settingMap.set(key, value)
    }
  }
}

async function waitForNext(event: FakeEvent<unknown>): Promise<unknown> {
  return await new Promise((resolve) => {
    const subscription = event((value) => {
      subscription.dispose()
      resolve(value)
    })
  })
}

const fake = {
  addFile(filePath: string, content: Uint8Array | string = ''): void {
    addFolder(path.posix.dirname(filePath))
    const byteList =
      typeof content === 'string' ? new TextEncoder().encode(content) : content
    state.entryMap.set(filePath, { byteList, type: FileType.File })
  },
  addFolder,
  change(settingMap: Readonly<Record<string, unknown>>): void {
    setSetting(settingMap)
    const event = createChangeEvent(Object.keys(settingMap))
    for (const listener of [...state.configurationListenerSet]) {
      listener(event)
    }
  },
  get channelList(): FakeOutputChannel[] {
    return [...state.channelSet]
  },
  get countMap(): Readonly<FakeCountMap> {
    return { ...state.countMap }
  },
  createContext(): ExtensionContext {
    const context: unknown = { subscriptions: [] }
    if (!isExtensionContext(context)) {
      throw new TypeError('The fake context lacks its subscriptions.')
    }
    return context
  },
  emit(kind: FakeWatcherKind, filePath: string): void {
    for (const watcher of [...state.watcherSet]) {
      for (const listener of [...(watcher.handlerMap.get(kind) ?? [])]) {
        listener(Uri.file(filePath))
      }
    }
  },
  fail(filePath: string, code: string): void {
    state.failureMap.set(filePath, code)
  },
  async waitForFirst(event: FakeEvent<unknown>): Promise<unknown> {
    const firedList = firedListByEvent.get(event) ?? []
    if (firedList.length > 0) {
      return firedList.at(0)
    }
    return await waitForNext(event)
  },
  get listenerCount(): number {
    return state.configurationListenerSet.size + state.folderListenerSet.size
  },
  onStat: (listener: FakeListener<string>): FakeDisposable =>
    subscribe(state.statListenerSet, listener),
  get providerList(): unknown[] {
    return [...state.providerSet]
  },
  remove(filePath: string): void {
    for (const key of [...state.entryMap.keys()]) {
      if (key === filePath || key.startsWith(`${filePath}/`)) {
        state.entryMap.delete(key)
      }
    }
  },
  reset(): void {
    state = createState()
    setFolderList(['/ws'])
  },
  set: setSetting,
  setFolderList,
  uri: (filePath: string): Uri => Uri.file(filePath),
  waitForNext,
  get watcherList(): FakeWatcher[] {
    return [...state.watcherSet]
  },
}

fake.reset()

export {
  EventEmitter,
  type FakeWatcherKind,
  FileDecoration,
  FileSystemError,
  FileType,
  Uri,
  fake,
  window,
  workspace,
}
