import type { Uri } from 'vscode'

type EmptyItemKind = 'file' | 'folder'

type EmptyItem = Readonly<{ kind: EmptyItemKind; uri: Readonly<Uri> }>

type EmptyCount = Readonly<{ fileCount: number; folderCount: number }>

export type { EmptyCount, EmptyItem, EmptyItemKind }
