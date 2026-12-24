import path from 'node:path'
import { type FileStat, type FileType, Uri, workspace } from 'vscode'

import { type Emptiness, isFileNotFound, readEmptiness } from './emptiness.ts'
import { isFile, isFolder, isUnlinkedFolder } from './fileType.ts'
import { globToRegExp } from './glob.ts'
import { runLimited } from './runLimited.ts'

type ExcludeMatcher = (relativePath: string) => boolean

type FolderEntry = readonly [string, FileType]

type FolderReport = (folder: Readonly<Uri>) => void

type FolderScan = Readonly<{ emptyCount: number; scannedCount: number }>

type ScanRun = Readonly<{ generation: number; report?: FolderReport }>

const scanConcurrency = 16

const excludeSectionList = ['files', 'search'] as const

function isNeverExcluded(): boolean {
  return false
}

function createExcludeMatcher(): ExcludeMatcher {
  const patternList = excludeSectionList.flatMap((section) => {
    const excludeMap = workspace
      .getConfiguration(section)
      .get<Readonly<Record<string, unknown>>>('exclude', {})
    return Object.entries(excludeMap)
      .filter(([, value]) => value === true)
      .map(([glob]) => globToRegExp(glob))
  })
  function isExcluded(relativePath: string): boolean {
    return patternList.some((pattern) => pattern.test(relativePath))
  }
  return isExcluded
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
): Promise<readonly FolderEntry[]> {
  try {
    return await workspace.fs.readDirectory(folder)
  } catch {
    return []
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

class EmptyFileIndex {
  readonly #emptyCountMap = new Map<string, number>()

  readonly #emptyFileSet = new Set<string>()

  #generation = 0

  #isExcluded: ExcludeMatcher = isNeverExcluded

  #isWhitespaceCounted = false

  #scannedCount = 0

  public clear(): void {
    this.#generation += 1
    this.#emptyFileSet.clear()
    this.#emptyCountMap.clear()
  }

  public countUnder(folder: Readonly<Uri>): number {
    return this.#emptyCountMap.get(folder.toString()) ?? 0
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
    return {
      emptyCount: this.#emptyFileSet.size,
      scannedCount: this.#scannedCount,
    }
  }

  public async update(uri: Readonly<Uri>, isCreated: boolean): Promise<Uri[]> {
    if (
      workspace.getWorkspaceFolder(uri) === undefined ||
      this.#isExcludedPath(workspace.asRelativePath(uri, false))
    ) {
      return []
    }
    const changedMap = new Map<string, Uri>()
    function report(folder: Readonly<Uri>): void {
      changedMap.set(folder.toString(), folder)
    }
    const stat = await findStat(uri)
    if (stat === 'gone') {
      this.#removeUnder(uri, report)
    } else if (stat !== undefined && isFile(stat.type)) {
      await this.#updateFile(uri, stat.size, report)
    } else if (stat !== undefined && isCreated && isFolder(stat.type)) {
      await this.#scan(uri, { generation: this.#generation, report })
    }
    return changedMap.values().toArray()
  }

  #add(file: Readonly<Uri>, report?: FolderReport): void {
    const key = file.toString()
    if (this.#emptyFileSet.has(key)) {
      return
    }

    this.#emptyFileSet.add(key)
    this.#shift(file, 1, report)
  }

  #isExcludedPath(relativePath: string): boolean {
    const segmentList = relativePath.split('/')
    return segmentList
      .keys()
      .some((index) =>
        this.#isExcluded(segmentList.slice(0, index + 1).join('/'))
      )
  }

  #isStale(run: ScanRun): boolean {
    return run.generation !== this.#generation
  }

  #remove(file: Readonly<Uri>, report: FolderReport): void {
    if (this.#emptyFileSet.delete(file.toString())) {
      this.#shift(file, -1, report)
    }
  }

  #removeUnder(uri: Readonly<Uri>, report: FolderReport): void {
    this.#remove(uri, report)
    const key = uri.toString()
    const prefix = `${key.replace(/\/$/v, '')}/`
    for (const file of this.#emptyFileSet) {
      if (file.startsWith(prefix)) {
        this.#remove(Uri.parse(file), report)
      }
    }
  }

  async #scan(folder: Readonly<Uri>, run: ScanRun): Promise<undefined> {
    if (this.#isStale(run)) {
      return
    }
    const entryList = await findEntryList(folder)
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
      this.#add(file, run.report)
    }
  }

  #shift(file: Readonly<Uri>, delta: number, report?: FolderReport): void {
    for (const folder of readAncestorList(file)) {
      const key = folder.toString()
      const count = this.countUnder(folder) + delta
      if (count > 0) {
        this.#emptyCountMap.set(key, count)
      } else {
        this.#emptyCountMap.delete(key)
      }
      report?.(folder)
    }
  }

  async #updateFile(
    file: Readonly<Uri>,
    size: number,
    report: FolderReport
  ): Promise<undefined> {
    const emptiness = await readEmptiness(file, size, this.#isWhitespaceCounted)
    if (emptiness === undefined) {
      this.#remove(file, report)
    } else {
      this.#add(file, report)
    }
  }
}

export { EmptyFileIndex, type FolderScan, scanConcurrency }
