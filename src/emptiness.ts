import { FileSystemError, type Uri, workspace } from 'vscode'

type Emptiness = 'empty' | 'whitespace'

const whitespaceScanMaxByteCount = 64 * 1024

function decodeText(byteList: Readonly<Uint8Array>): string {
  if (byteList.at(0) === 0xff && byteList.at(1) === 0xfe) {
    return new TextDecoder('utf-16le').decode(byteList)
  }
  if (byteList.at(0) === 0xfe && byteList.at(1) === 0xff) {
    return new TextDecoder('utf-16be').decode(byteList)
  }
  return new TextDecoder('utf-8').decode(byteList)
}

function isWhitespaceOnly(text: string): boolean {
  return /^\s*$/v.test(text)
}

function isFileNotFound(error: unknown): boolean {
  return error instanceof FileSystemError && error.code === 'FileNotFound'
}

async function readEmptiness(
  uri: Readonly<Uri>,
  size: number,
  whitespaceOnly: boolean
): Promise<Emptiness | undefined> {
  if (size === 0) {
    return 'empty'
  }
  if (!whitespaceOnly || size > whitespaceScanMaxByteCount) {
    return undefined
  }
  const text = decodeText(await workspace.fs.readFile(uri))
  if (isWhitespaceOnly(text)) {
    return 'whitespace'
  }
  return undefined
}

export {
  type Emptiness,
  isFileNotFound,
  readEmptiness,
  whitespaceScanMaxByteCount,
}
