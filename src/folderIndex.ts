import { type FileStat, type FileType, Uri, workspace } from 'vscode'

import { type Emptiness, isFileNotFound, readEmptiness } from './emptiness.ts'
import type { EmptyCount, EmptyItem } from './emptyItem.ts'
import { EmptyItemStore, type FolderReport } from './emptyItemStore.ts'
import { createExcludeMatcher, isNeverExcluded } from './exclude.ts'
import { isFile, isFolder, isUnlinkedFolder } from './fileType.ts'
import type { GlobMatcher } from './glob.ts'
import { runLimited } from './runLimited.ts'

type FolderEntry = readonly [string, FileType]

type FolderScan = Readonly<{ count: EmptyCount; scannedCount: number }>

type ScanRun = Readonly<{ generation: number; report?: FolderReport }>

const scanConcurrency = 16

function isWorkspaceRoot(uri: Readonly<Uri>): boolean {
  return workspace.getWorkspaceFolder(uri)?.uri.toString() === uri.toString()
}

async function findStat(
  uri: Readonly<Uri>
): Promise<'gone' | FileStat | undefined> {
  try {
    return await workspace.fs.stat(uri)
  } catch (error) {
    if (isFileNotFound(error)) {
      return 'gone'
    }
    return undefined
  }
}

async function findEntryList(
  folder: Readonly<Uri>
): Promise<readonly FolderEntry[] | undefined> {
  try {
    return await workspace.fs.readDirectory(folder)
  } catch {
    return undefined
  }
}

async function findEmptiness(
  file: Readonly<Uri>,
  isWhitespaceCounted: boolean
): Promise<Emptiness | undefined> {
  try {
    const { size } = await workspace.fs.stat(file)
    return await readEmptiness(file, size, isWhitespaceCounted)
  } catch {
    return undefined
  }
}

class EmptyItemIndex {
  #generation = 0

  #isExcluded: GlobMatcher = isNeverExcluded

  #isWhitespaceCounted = false

  #scannedCount = 0

  readonly #store = new EmptyItemStore()

  public get itemList(): readonly EmptyItem[] {
    return this.#store.itemList
  }

  public get total(): EmptyCount {
    return this.#store.total
  }

  public clear(): void {
    this.#generation += 1
    this.#store.clear()
  }

  public countUnder(folder: Readonly<Uri>): EmptyCount {
    return this.#store.countUnder(folder)
  }

  public isEmptyFolder(uri: Readonly<Uri>): boolean {
    return this.#store.isEmptyFolder(uri)
  }

  public async rebuild(
    isWhitespaceCounted: boolean
  ): Promise<FolderScan | undefined> {
    this.clear()
    this.#isExcluded = createExcludeMatcher()
    this.#isWhitespaceCounted = isWhitespaceCounted
    this.#scannedCount = 0
    const run = { generation: this.#generation }
    await runLimited(workspace.workspaceFolders ?? [], 1, async ({ uri }) => {
      await this.#scan(uri, run)
    })
    if (this.#isStale(run)) {
      return undefined
    }
    return { count: this.total, scannedCount: this.#scannedCount }
  }

  public async update(uri: Readonly<Uri>, isCreated: boolean): Promise<Uri[]> {
    if (this.#isOutside(uri)) {
      return []
    }
    const changedMap = new Map<string, Uri>()
    function report(folder: Readonly<Uri>): void {
      changedMap.set(folder.toString(), folder)
    }
    const stat = await findStat(uri)
    if (stat === 'gone') {
      this.#store.removeUnder(uri, report)
    } else if (stat !== undefined && isFile(stat.type)) {
      await this.#updateFile(uri, stat.size, report)
    } else if (stat !== undefined && isCreated && isFolder(stat.type)) {
      await this.#scan(uri, { generation: this.#generation, report })
    }
    return changedMap.values().toArray()
  }

  public async updateFolder(folder: Readonly<Uri>): Promise<Uri[]> {
    if (this.#isOutside(folder)) {
      return []
    }
    const run = { generation: this.#generation }
    const entryList = await findEntryList(folder)
    if (entryList === undefined || this.#isStale(run)) {
      return []
    }
    const changedList: Uri[] = []
    this.#setFolder(folder, entryList.length === 0, (changed) => {
      changedList.push(changed)
    })
    return changedList
  }

  #isExcludedPath(relativePath: string): boolean {
    const segmentList = relativePath.split('/')
    return segmentList
      .keys()
      .some((index) =>
        this.#isExcluded(segmentList.slice(0, index + 1).join('/'))
      )
  }

  #isOutside(uri: Readonly<Uri>): boolean {
    return (
      workspace.getWorkspaceFolder(uri) === undefined ||
      this.#isExcludedPath(workspace.asRelativePath(uri, false))
    )
  }

  #isStale(run: ScanRun): boolean {
    return run.generation !== this.#generation
  }

  async #scan(folder: Readonly<Uri>, run: ScanRun): Promise<undefined> {
    if (this.#isStale(run)) {
      return
    }
    const entryList = await findEntryList(folder)
    if (entryList === undefined || this.#isStale(run)) {
      return
    }
    this.#setFolder(folder, entryList.length === 0, run.report)
    const subfolderList: Uri[] = []
    await runLimited(entryList, scanConcurrency, async ([name, type]) => {
      const child = Uri.joinPath(folder, name)
      if (
        !this.#isStale(run) &&
        !this.#isExcluded(workspace.asRelativePath(child, false))
      ) {
        if (isUnlinkedFolder(type)) {
          subfolderList.push(child)
        } else if (isFile(type)) {
          await this.#scanFile(child, run)
        }
      }
    })
    await runLimited(subfolderList, 1, async (subfolder) => {
      await this.#scan(subfolder, run)
    })
  }

  async #scanFile(file: Readonly<Uri>, run: ScanRun): Promise<undefined> {
    this.#scannedCount += 1
    const emptiness = await findEmptiness(file, this.#isWhitespaceCounted)
    if (emptiness !== undefined && !this.#isStale(run)) {
      this.#store.add({ kind: 'file', uri: file }, run.report)
    }
  }

  #setFolder(
    folder: Readonly<Uri>,
    isEmpty: boolean,
    report?: FolderReport
  ): void {
    if (isEmpty && !isWorkspaceRoot(folder)) {
      this.#store.add({ kind: 'folder', uri: folder }, report)
    } else if (this.isEmptyFolder(folder)) {
      this.#store.remove(folder, report)
    }
  }

  async #updateFile(
    file: Readonly<Uri>,
    size: number,
    report: FolderReport
  ): Promise<undefined> {
    const emptiness = await readEmptiness(file, size, this.#isWhitespaceCounted)
    if (emptiness === undefined) {
      this.#store.remove(file, report)
    } else {
      this.#store.add({ kind: 'file', uri: file }, report)
    }
  }
}

export { EmptyItemIndex, type FolderScan, scanConcurrency }
