import { FileSystemError, type Uri, workspace } from 'vscode'

type Emptiness = 'empty' | 'whitespace'

const kibibyteByteCount = 1024

const whitespaceScanMaxKibibyteCount = 64

const whitespaceScanMaxByteCount =
  whitespaceScanMaxKibibyteCount * kibibyteByteCount

const byteOrderMarkHigh = 0xfe

const byteOrderMarkLow = 0xff

function findEncoding(first?: number, second?: number): string {
  if (first === byteOrderMarkLow && second === byteOrderMarkHigh) {
    return 'utf-16le'
  }
  if (first === byteOrderMarkHigh && second === byteOrderMarkLow) {
    return 'utf-16be'
  }
  return 'utf8'
}

async function readText(uri: Readonly<Uri>): Promise<string> {
  const byteList = await workspace.fs.readFile(uri)
  const decoder = new TextDecoder(findEncoding(byteList.at(0), byteList.at(1)))
  return decoder.decode(byteList)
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
  isWhitespaceCounted: boolean
): Promise<Emptiness | undefined> {
  if (size === 0) {
    return 'empty'
  }
  if (!isWhitespaceCounted || size > whitespaceScanMaxByteCount) {
    return undefined
  }
  if (isWhitespaceOnly(await readText(uri))) {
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
