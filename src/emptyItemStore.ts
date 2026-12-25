import path from 'node:path'
import { type Uri, workspace } from 'vscode'

import type { EmptyCount, EmptyItem } from './emptyItem.ts'

type FolderReport = (folder: Readonly<Uri>) => void

const noCount: EmptyCount = { fileCount: 0, folderCount: 0 }

function shiftCount(
  { fileCount, folderCount }: EmptyCount,
  { kind }: EmptyItem,
  delta: number
): EmptyCount {
  if (kind === 'folder') {
    return { fileCount, folderCount: folderCount + delta }
  }
  return { fileCount: fileCount + delta, folderCount }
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

class EmptyItemStore {
  readonly #countMap = new Map<string, EmptyCount>()

  readonly #itemMap = new Map<string, EmptyItem>()

  #total = noCount

  public get itemList(): readonly EmptyItem[] {
    return this.#itemMap.values().toArray()
  }

  public get total(): EmptyCount {
    return this.#total
  }

  public add(item: EmptyItem, report?: FolderReport): void {
    const key = item.uri.toString()
    if (this.#itemMap.get(key)?.kind === item.kind) {
      return
    }
    this.remove(item.uri, report)
    this.#itemMap.set(key, item)
    this.#shift(item, 1, report)
  }

  public clear(): void {
    this.#itemMap.clear()
    this.#countMap.clear()
    this.#total = noCount
  }

  public countUnder(folder: Readonly<Uri>): EmptyCount {
    return this.#countMap.get(folder.toString()) ?? noCount
  }

  public isEmptyFolder(uri: Readonly<Uri>): boolean {
    return this.#itemMap.get(uri.toString())?.kind === 'folder'
  }

  public remove(uri: Readonly<Uri>, report?: FolderReport): void {
    const key = uri.toString()
    const item = this.#itemMap.get(key)
    if (item === undefined) {
      return
    }
    this.#itemMap.delete(key)
    this.#shift(item, -1, report)
  }

  public removeUnder(uri: Readonly<Uri>, report: FolderReport): void {
    this.remove(uri, report)
    const key = uri.toString()
    const prefix = `${key.replace(/\/$/v, '')}/`
    for (const [itemKey, item] of this.#itemMap) {
      if (itemKey.startsWith(prefix)) {
        this.remove(item.uri, report)
      }
    }
  }

  #shift(item: EmptyItem, delta: number, report?: FolderReport): void {
    this.#total = shiftCount(this.#total, item, delta)
    if (item.kind === 'folder') {
      report?.(item.uri)
    }
    for (const folder of readAncestorList(item.uri)) {
      this.#countMap.set(
        folder.toString(),
        shiftCount(this.countUnder(folder), item, delta)
      )
      report?.(folder)
    }
  }
}

export { EmptyItemStore, type FolderReport }
