import path from 'node:path'
import {
  type Command,
  type Disposable,
  ThemeIcon,
  type TreeDataProvider,
  TreeItem,
  window,
  workspace,
} from 'vscode'

import type { EmptyItem } from './emptyItem.ts'
import type { EmptyItemIndex } from './folderIndex.ts'
import { message } from './message.ts'

type EmptyItemEvent = NonNullable<
  TreeDataProvider<EmptyItem>['onDidChangeTreeData']
>

type EmptyItemSource = Readonly<Pick<EmptyItemIndex, 'itemList' | 'total'>>

const emptyItemViewId = 'emptyFiles.view'

function createCommand({ kind, uri }: EmptyItem): Command {
  if (kind === 'folder') {
    return {
      arguments: [uri],
      command: 'revealInExplorer',
      title: message.view.command.reveal,
    }
  }
  return {
    arguments: [uri],
    command: 'vscode.open',
    title: message.view.command.open,
  }
}

function findIcon({ kind }: EmptyItem): ThemeIcon {
  if (kind === 'folder') {
    return ThemeIcon.Folder
  }
  return ThemeIcon.File
}

function readParentPath({ uri }: EmptyItem): string {
  const parentPath = path.posix.dirname(workspace.asRelativePath(uri))
  if (parentPath === '.') {
    return ''
  }
  return parentPath
}

function createRow(item: EmptyItem): TreeItem {
  const row = new TreeItem(item.uri)
  row.command = createCommand(item)
  row.description = readParentPath(item)
  row.iconPath = findIcon(item)
  row.id = item.uri.toString()
  return row
}

function readSortedList(index: Readonly<EmptyItemIndex>): EmptyItem[] {
  return index.itemList.toSorted((left, right) =>
    left.uri.path.localeCompare(right.uri.path)
  )
}

function describeTotal({ itemList, total }: EmptyItemSource): string {
  if (itemList.length === 0) {
    return ''
  }
  return message.view.count(total)
}

function describeNone({ itemList }: EmptyItemSource): string {
  if (itemList.length === 0) {
    return message.view.none
  }
  return ''
}

function createEmptyItemView(
  index: Readonly<EmptyItemIndex>,
  onDidChange: EmptyItemEvent
): Disposable[] {
  const view = window.createTreeView(emptyItemViewId, {
    treeDataProvider: {
      getChildren: (parent?: EmptyItem): EmptyItem[] => {
        if (parent === undefined) {
          return readSortedList(index)
        }
        return []
      },
      getTreeItem: createRow,
      onDidChangeTreeData: onDidChange,
    },
  })
  const subscription = onDidChange(() => {
    view.description = describeTotal(index)
    view.message = describeNone(index)
  })
  return [view, subscription]
}

export { createEmptyItemView, emptyItemViewId }
