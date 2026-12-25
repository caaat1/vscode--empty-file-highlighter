import type { EmptyCount } from './emptyItem.ts'

const blankKind = 'empty or whitespace-only'

function describeByteCount(count: number): string {
  if (count === 1) {
    return '1 Byte'
  }
  return `${String(count)} Bytes`
}

function describeFileCount(count: number, kind: string): string {
  if (count === 1) {
    return `1 ${kind} file`
  }
  return `${String(count)} ${kind} files`
}

function describeFolderCount(count: number): string {
  if (count === 1) {
    return '1 empty folder'
  }
  return `${String(count)} empty folders`
}

function describeCount(
  { fileCount, folderCount }: EmptyCount,
  kind: string
): string {
  if (folderCount === 0) {
    return describeFileCount(fileCount, kind)
  }
  if (fileCount === 0) {
    return describeFolderCount(folderCount)
  }
  const file = describeFileCount(fileCount, kind)
  return `${file} and ${describeFolderCount(folderCount)}`
}

const message = {
  badge: {
    fileDefault: '∅',
    folderEmpty: '∅',
    folderHolding: '∋',
  },
  output: {
    line: {
      folderScan: (
        { fileCount, folderCount }: EmptyCount,
        scannedCount: number,
        durationMs: number
      ): string =>
        `Folder marks: ${describeFileCount(fileCount, 'empty')} ` +
        `among ${String(scannedCount)} scanned, ` +
        `${describeFolderCount(folderCount)}, ` +
        `in ${String(durationMs)} ms.`,
    },
    name: 'Empty File & Folder Highlighter',
  },
  tooltip: {
    fileEmpty: 'This file is completely empty (0 Bytes).',
    fileWhitespace: (size: number): string =>
      `This file holds only whitespace (${describeByteCount(size)}).`,
    folderEmpty: 'This folder is completely empty.',
    folderHolding: (count: EmptyCount): string =>
      `This folder holds ${describeCount(count, 'empty')}.`,
    folderHoldingWhitespace: (count: EmptyCount): string =>
      `This folder holds ${describeCount(count, blankKind)}.`,
  },
  view: {
    command: {
      open: 'Open File',
      reveal: 'Reveal in Explorer',
    },
    count: ({ fileCount, folderCount }: EmptyCount): string =>
      String(fileCount + folderCount),
    none: 'No empty files or folders.',
  },
} as const

export { message }
