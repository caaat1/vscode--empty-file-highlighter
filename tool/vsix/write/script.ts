import { mkdir } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { createVSIX } from '@vscode/vsce'

import packageJson from '../../../package.json' with { type: 'json' }

const root = fileURLToPath(new URL('../../../', import.meta.url))

await mkdir(new URL('../../../vsix/', import.meta.url), { recursive: true })
await createVSIX({
  cwd: root,
  dependencies: false,
  packagePath: path.join(root, 'vsix', `${packageJson.version}.vsix`),
})
