import path from 'node:path'
import { FileType, Uri, workspace } from 'vscode'

import { isFileNotFound, readEmptiness } from './emptiness.ts'
import { globToRegExp } from './glob.ts'

type ExcludeMatcher = (relativePath: string) => boolean

type FolderScan = Readonly<{ emptyCount: number; scannedCount: number }>

type UriChangeMap = Map<string, Uri>

const scanConcurrency = 16

const excludeSectionList = ['files', 'search'] as const

async function runLimited<T_Item>(
  itemList: readonly T_Item[],
  limit: number,
  task: (item: T_Item) => Promise<undefined>
): Promise<undefined> {
  const iterator = itemList.values()
  const work = async (): Promise<undefined> => {
    for (const item of iterator) {
      await task(item)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, itemList.length) }, work)
  )
}

function createExcludeMatcher(): ExcludeMatcher {
  const patternList: RegExp[] = []
  for (const section of excludeSectionList) {
    const excludeMap = workspace
      .getConfiguration(section)
      .get<Record<string, unknown>>('exclude', {})
    for (const [glob, on] of Object.entries(excludeMap)) {
      if (on === true) {
        patternList.push(globToRegExp(glob))
      }
    }
  }
  return (relativePath) =>
    patternList.some((pattern) => pattern.test(relativePath))
}

function readAncestorList(uri: Readonly<Uri>): Uri[] {
  const root = workspace.getWorkspaceFolder(uri)
  if (root === undefined) {
    return []
  }
  const ancestorList: Uri[] = []
  let current = uri
  while (current.path.length > root.uri.path.length) {
    current = current.with({ path: path.posix.dirname(current.path) })
    ancestorList.push(current)
  }
  return ancestorList
}

function hasType(type: FileType, part: FileType): boolean {
  return (type & part) !== 0
}

class EmptyFileIndex {
  readonly #emptyCountMap = new Map<string, number>()

  readonly #emptyFileSet = new Set<string>()

  #generation = 0

  #isExcluded: ExcludeMatcher = () => false

  #scannedCount = 0

  #whitespaceOnly = false

  public clear(): void {
    this.#generation += 1
    this.#emptyFileSet.clear()
    this.#emptyCountMap.clear()
  }

  public countUnder(folder: Readonly<Uri>): number {
    return this.#emptyCountMap.get(folder.toString()) ?? 0
  }

  public async rebuild(
    whitespaceOnly: boolean
  ): Promise<FolderScan | undefined> {
    this.clear()
    const generation = this.#generation
    this.#isExcluded = createExcludeMatcher()
    this.#whitespaceOnly = whitespaceOnly
    this.#scannedCount = 0
    if (workspace.workspaceFolders != undefined) {
      for (const folder of workspace.workspaceFolders) {
        await this.#scan(folder.uri, generation, new Map())
      }
    }
    if (generation !== this.#generation) {
      return undefined
    }
    return {
      emptyCount: this.#emptyFileSet.size,
      scannedCount: this.#scannedCount,
    }
  }

  public async update(uri: Readonly<Uri>, created: boolean): Promise<Uri[]> {
    const changedMap: UriChangeMap = new Map()
    if (
      workspace.getWorkspaceFolder(uri) === undefined ||
      this.#isExcludedPath(workspace.asRelativePath(uri, false))
    ) {
      return []
    }
    let stat
    try {
      stat = await workspace.fs.stat(uri)
    } catch (error) {
      if (isFileNotFound(error)) {
        this.#removeUnder(uri, changedMap)
      }
      return [...changedMap.values()]
    }
    if (hasType(stat.type, FileType.Directory)) {
      if (created) {
        await this.#scan(uri, this.#generation, changedMap)
      }
    } else if (hasType(stat.type, FileType.File)) {
      const emptiness = await readEmptiness(
        uri,
        stat.size,
        this.#whitespaceOnly
      )
      if (emptiness === undefined) {
        this.#remove(uri, changedMap)
      } else {
        this.#add(uri, changedMap)
      }
    }
    return [...changedMap.values()]
  }

  #add(file: Readonly<Uri>, changedMap: UriChangeMap): void {
    const key = file.toString()
    if (this.#emptyFileSet.has(key)) {
      return
    }
    this.#emptyFileSet.add(key)
    this.#shift(file, 1, changedMap)
  }

  #isExcludedPath(relativePath: string): boolean {
    const segmentList = relativePath.split('/')
    for (let count = 1; count <= segmentList.length; count += 1) {
      if (this.#isExcluded(segmentList.slice(0, count).join('/'))) {
        return true
      }
    }
    return false
  }

  #remove(file: Readonly<Uri>, changedMap: UriChangeMap): void {
    if (this.#emptyFileSet.delete(file.toString())) {
      this.#shift(file, -1, changedMap)
    }
  }

  #removeUnder(uri: Readonly<Uri>, changedMap: UriChangeMap): void {
    const key = uri.toString()
    const prefix = key.endsWith('/') ? key : `${key}/`
    for (const file of [...this.#emptyFileSet]) {
      if (file === key || file.startsWith(prefix)) {
        this.#remove(Uri.parse(file), changedMap)
      }
    }
  }

  async #scan(
    folder: Readonly<Uri>,
    generation: number,
    changedMap: UriChangeMap
  ): Promise<undefined> {
    type FolderEntry = readonly [string, FileType]
    let entryList: FolderEntry[]
    try {
      entryList = await workspace.fs.readDirectory(folder)
    } catch {
      return
    }
    if (generation !== this.#generation) {
      return
    }
    const subfolderList: Uri[] = []
    await runLimited(entryList, scanConcurrency, async ([name, type]) => {
      if (generation !== this.#generation) {
        return
      }
      const child = Uri.joinPath(folder, name)
      if (this.#isExcluded(workspace.asRelativePath(child, false))) {
        return
      }
      if (hasType(type, FileType.Directory)) {
        if (!hasType(type, FileType.SymbolicLink)) {
          subfolderList.push(child)
        }
        return
      }
      if (!hasType(type, FileType.File)) {
        return
      }
      this.#scannedCount += 1
      await this.#scanFile(child, generation, changedMap)
    })
    for (const subfolder of subfolderList) {
      if (generation !== this.#generation) {
        return
      }
      await this.#scan(subfolder, generation, changedMap)
    }
  }

  async #scanFile(
    file: Readonly<Uri>,
    generation: number,
    changedMap: UriChangeMap
  ): Promise<undefined> {
    try {
      const stat = await workspace.fs.stat(file)
      const emptiness = await readEmptiness(
        file,
        stat.size,
        this.#whitespaceOnly
      )
      if (emptiness !== undefined && generation === this.#generation) {
        this.#add(file, changedMap)
      }
    } catch {}
  }

  #shift(file: Readonly<Uri>, delta: number, changedMap: UriChangeMap): void {
    for (const folder of readAncestorList(file)) {
      const key = folder.toString()
      const count = (this.#emptyCountMap.get(key) ?? 0) + delta
      if (count > 0) {
        this.#emptyCountMap.set(key, count)
      } else {
        this.#emptyCountMap.delete(key)
      }
      changedMap.set(key, folder)
    }
  }
}

export { EmptyFileIndex, type FolderScan, scanConcurrency }
