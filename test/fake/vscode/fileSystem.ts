import path from 'node:path'

import { FileSystemError } from './fileSystemError.ts'
import { fileType } from './fileType.ts'
import { FakeState } from './state.ts'
import type { FakeEntry } from './type.ts'
import type { Uri } from './uri.ts'

type FakeFileStat = Readonly<{
  ctime: number
  mtime: number
  size: number
  type: number
}>

function readEntry(uri: Readonly<Uri>): FakeEntry {
  const failure = FakeState.current.failureMap.get(uri.path)
  if (failure !== undefined) {
    throw new FileSystemError(`Failing: ${uri.toString()}`, failure)
  }
  const entry = FakeState.current.entryMap.get(uri.path)
  if (entry === undefined) {
    throw new FileSystemError(
      `File not found: ${uri.toString()}`,
      'FileNotFound'
    )
  }
  return entry
}

function isWritableFileSystem(scheme: string): boolean | undefined {
  if (scheme === 'file') {
    return true
  }
  return undefined
}

async function readDirectory(
  uri: Readonly<Uri>
): Promise<(readonly [string, number])[]> {
  FakeState.current.counter.count('readDirectory')
  if (readEntry(uri).type === fileType.File) {
    throw new FileSystemError(
      `Not a folder: ${uri.toString()}`,
      'FileNotADirectory'
    )
  }
  await Promise.resolve()
  return [...FakeState.current.entryMap]
    .filter(
      ([entryPath]) =>
        entryPath !== uri.path && path.posix.dirname(entryPath) === uri.path
    )
    .map(([entryPath, child]) => [path.posix.basename(entryPath), child.type])
}

async function readFile(uri: Readonly<Uri>): Promise<Uint8Array> {
  FakeState.current.counter.count('readFile')
  return await FakeState.current.counter.runInFlight(() => {
    const { byteList, type } = readEntry(uri)
    if (type !== fileType.File) {
      throw new FileSystemError(
        `Not a file: ${uri.toString()}`,
        'FileIsADirectory'
      )
    }
    return byteList
  })
}

async function stat(uri: Readonly<Uri>): Promise<FakeFileStat> {
  FakeState.current.counter.count('stat')
  FakeState.current.statListenerRegistry.notify(uri.path)
  return await FakeState.current.counter.runInFlight(() => {
    const { byteList, type } = readEntry(uri)
    return { ctime: 0, mtime: 0, size: byteList.length, type }
  })
}

const fileSystem = { isWritableFileSystem, readDirectory, readFile, stat }

export { fileSystem }
