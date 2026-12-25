import {
  createOutputChannel,
  createTreeView,
  registerFileDecorationProvider,
} from './vscode/window.ts'

const window = {
  createOutputChannel,
  createTreeView,
  registerFileDecorationProvider,
}

export { EventEmitter } from './vscode/eventEmitter.ts'
export { FileDecoration } from './vscode/fileDecoration.ts'
export { FileSystemError } from './vscode/fileSystemError.ts'
export { fileType as FileType } from './vscode/fileType.ts'
export { themeIcon as ThemeIcon } from './vscode/themeIcon.ts'
export { TreeItem } from './vscode/treeItem.ts'
export { Uri } from './vscode/uri.ts'
export { workspace } from './vscode/workspace.ts'
export { window }
