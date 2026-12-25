import path from 'node:path'
import type { Uri } from 'vscode'

type ChangeKind = 'change' | 'create' | 'delete'

type PendingChange = Readonly<{
  isCreated: boolean
  isParentChanged: boolean
  uri: Readonly<Uri>
}>

function mergeUriList(uriList: readonly Readonly<Uri>[]): Uri[] {
  const uriMap = new Map(uriList.map((uri) => [uri.toString(), uri]))
  return uriMap.values().toArray()
}

function readParentList(changeList: readonly PendingChange[]): Uri[] {
  return mergeUriList(
    changeList
      .filter(({ isParentChanged }) => isParentChanged)
      .map(({ uri }) => uri.with({ path: path.posix.dirname(uri.path) }))
  )
}

class PendingBatch {
  readonly #changeMap = new Map<string, PendingChange>()

  public add(uri: Readonly<Uri>, kind: ChangeKind): void {
    const key = uri.toString()
    const { isCreated = false, isParentChanged = false } =
      this.#changeMap.get(key) ?? {}
    this.#changeMap.set(key, {
      isCreated: isCreated || kind === 'create',
      isParentChanged: isParentChanged || kind !== 'change',
      uri,
    })
  }

  public clear(): void {
    this.#changeMap.clear()
  }

  public take(): readonly PendingChange[] {
    const changeList = this.#changeMap.values().toArray()
    this.clear()
    return changeList
  }
}

export {
  type ChangeKind,
  PendingBatch,
  type PendingChange,
  mergeUriList,
  readParentList,
}
