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

const message = {
  badge: {
    fileDefault: '∅',
    folder: '∋',
  },
  output: {
    line: {
      folderScan: (
        emptyCount: number,
        scannedCount: number,
        durationMs: number
      ): string =>
        `Folder marks: ${describeFileCount(emptyCount, 'empty')} ` +
        `among ${String(scannedCount)} scanned, ` +
        `in ${String(durationMs)} ms.`,
    },
    name: 'Empty File Highlighter Plus',
  },
  tooltip: {
    fileEmpty: 'This file is completely empty (0 Bytes).',
    fileWhitespace: (size: number): string =>
      `This file holds only whitespace (${describeByteCount(size)}).`,
    folderEmpty: (count: number): string =>
      `This folder holds ${describeFileCount(count, 'empty')}.`,
    folderEmptyOrWhitespace: (count: number): string =>
      `This folder holds ${describeFileCount(count, blankKind)}.`,
  },
} as const

export { message }
