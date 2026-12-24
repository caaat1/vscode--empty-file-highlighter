import { FileType } from 'vscode'

const linkedFile: number = FileType.File + FileType.SymbolicLink

const linkedFolder: number = FileType.Directory + FileType.SymbolicLink

function isFile(type: FileType): boolean {
  return [FileType.File, linkedFile].includes(type)
}

function isFolder(type: FileType): boolean {
  return [FileType.Directory, linkedFolder].includes(type)
}

function isUnlinkedFolder(type: FileType): boolean {
  return type === FileType.Directory
}

export { isFile, isFolder, isUnlinkedFolder }
