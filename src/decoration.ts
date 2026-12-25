import { FileDecoration, type Uri, workspace } from 'vscode'

import { type Emptiness, readEmptiness } from './emptiness.ts'
import type { EmptyCount } from './emptyItem.ts'
import { isFile } from './fileType.ts'
import type { EmptyItemIndex } from './folderIndex.ts'
import { message } from './message.ts'
import { isWhitespaceOnlyOn, readBadgeStyle } from './setting.ts'

function describeFile(emptiness: Emptiness, size: number): string {
  if (emptiness === 'empty') {
    return message.tooltip.fileEmpty
  }
  return message.tooltip.fileWhitespace(size)
}

function describeFolder(count: EmptyCount): string {
  if (isWhitespaceOnlyOn()) {
    return message.tooltip.folderHoldingWhitespace(count)
  }
  return message.tooltip.folderHolding(count)
}

function createBadge(text: string, tooltip: string): FileDecoration {
  const decoration = new FileDecoration(text, tooltip)
  decoration.propagate = false
  return decoration
}

async function readFileDecoration(
  uri: Readonly<Uri>
): Promise<FileDecoration | undefined> {
  const { size, type } = await workspace.fs.stat(uri)
  if (!isFile(type)) {
    return undefined
  }
  const emptiness = await readEmptiness(uri, size, isWhitespaceOnlyOn())
  if (emptiness === undefined) {
    return undefined
  }
  return createBadge(readBadgeStyle(), describeFile(emptiness, size))
}

function findFolderDecoration(
  uri: Readonly<Uri>,
  index: Readonly<EmptyItemIndex>
): FileDecoration | undefined {
  if (index.isEmptyFolder(uri)) {
    return createBadge(message.badge.folderEmpty, message.tooltip.folderEmpty)
  }
  const count = index.countUnder(uri)
  if (count.fileCount + count.folderCount === 0) {
    return undefined
  }
  return createBadge(message.badge.folderHolding, describeFolder(count))
}

export { findFolderDecoration, readFileDecoration }
