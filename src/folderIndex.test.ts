import assert from 'node:assert/strict'
import { beforeEach, test } from 'node:test'
import { Uri } from 'vscode'

import { fake } from '../test/fake/vscode/control.ts'

import { EmptyItemIndex, scanConcurrency } from './folderIndex.ts'

const manyFileCount = 10 * scanConcurrency

const standardFileList = [
  ['/ws/a.txt', ''],
  ['/ws/full.txt', 'text'],
  ['/ws/src/deep/e1.txt', ''],
  ['/ws/src/deep/e2.txt', ''],
  ['/ws/src/blank.txt', '\n'],
  ['/ws/node_modules/pkg/empty.js', ''],
  ['/ws/.git/HEAD', ''],
  ['/ws/clean/x.txt', 'text'],
  ['/ws/when/e.txt', ''],
  ['/ws/linked/e.txt', ''],
] as const

function addStandardWorkspace(): void {
  fake.addFolder('/ws/linked', { isLink: true })
  for (const [filePath, content] of standardFileList) {
    fake.addFile(filePath, content)
  }
  fake.set({
    'files.exclude': {
      '**/.git': true,
      '**/when': { when: '$(basename).ts' },
    },
    'search.exclude': { '**/node_modules': true },
  })
}

function addManyFile(content: string): void {
  for (let number = 0; number < manyFileCount; number += 1) {
    fake.addFile(`/ws/many/${String(number)}.txt`, content)
  }
}

function readCountMap(
  index: Readonly<EmptyItemIndex>,
  pathList: readonly string[]
): Readonly<Record<string, number>> {
  return Object.fromEntries(
    pathList.map((folderPath) => [
      folderPath,
      index.countUnder(Uri.file(folderPath)).fileCount,
    ])
  )
}

function readPathList(
  uriList: readonly Readonly<Pick<Uri, 'path'>>[]
): string[] {
  return uriList
    .map((uri) => uri.path)
    .toSorted((left, right) => left.localeCompare(right))
}

beforeEach(() => {
  fake.reset()
  addStandardWorkspace()
})

await test('rebuild: counts empty files in every folder above them', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  assert.deepEqual(
    readCountMap(index, ['/ws', '/ws/src', '/ws/src/deep', '/ws/clean']),
    { '/ws': 4, '/ws/clean': 0, '/ws/src': 2, '/ws/src/deep': 2 }
  )
})

await test('rebuild: skips what files.exclude and search.exclude name', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  assert.deepEqual(
    readCountMap(index, [
      '/ws/.git',
      '/ws/node_modules',
      '/ws/node_modules/pkg',
    ]),
    { '/ws/.git': 0, '/ws/node_modules': 0, '/ws/node_modules/pkg': 0 }
  )
})

await test('rebuild: applies no pattern set to a `when` clause', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  assert.equal(index.countUnder(Uri.file('/ws/when')).fileCount, 1)
})

await test('rebuild: does not enter a linked folder', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  assert.equal(index.countUnder(Uri.file('/ws/linked')).fileCount, 0)
})

await test('rebuild: counts whitespace-only files when asked to', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(true)
  assert.deepEqual(readCountMap(index, ['/ws', '/ws/src']), {
    '/ws': 5,
    '/ws/src': 3,
  })
})

await test('rebuild: passes over a folder it cannot read', async () => {
  const index = new EmptyItemIndex()
  fake.fail('/ws/src/deep', 'NoPermissions')
  await index.rebuild(false)
  assert.deepEqual(readCountMap(index, ['/ws', '/ws/src']), {
    '/ws': 2,
    '/ws/src': 0,
  })
})

await test('rebuild: covers every workspace folder', async () => {
  const index = new EmptyItemIndex()
  fake.setFolderList(['/ws', '/other'])
  fake.addFile('/other/e.txt')
  await index.rebuild(false)
  assert.deepEqual(readCountMap(index, ['/ws', '/other']), {
    '/other': 1,
    '/ws': 4,
  })
})

await test('rebuild: resolves with the empty and the scanned files, excluded ones not among them', async () => {
  const index = new EmptyItemIndex()
  assert.deepEqual(await index.rebuild(false), {
    count: { fileCount: 4, folderCount: 0 },
    scannedCount: 7,
  })
})

await test('rebuild: looks at no more files at once than scanConcurrency, reading included', async () => {
  const index = new EmptyItemIndex()
  addManyFile(' ')
  await index.rebuild(true)
  assert.equal(index.countUnder(Uri.file('/ws/many')).fileCount, manyFileCount)
  const {
    countMap: { maxInFlight },
  } = fake
  assert.ok(maxInFlight <= scanConcurrency, `${String(maxInFlight)} at once`)
  assert.ok(maxInFlight > 1, 'yet more than one')
})

await test('rebuild: starts afresh', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.remove('/ws/src')
  await index.rebuild(false)
  assert.deepEqual(readCountMap(index, ['/ws', '/ws/src']), {
    '/ws': 2,
    '/ws/src': 0,
  })
})

await test('rebuild: counts empty folders apart from files', async () => {
  const index = new EmptyItemIndex()
  fake.addFolder('/ws/src/void')
  await index.rebuild(false)
  const count = { fileCount: 2, folderCount: 1 }
  assert.deepEqual(index.total, { fileCount: 4, folderCount: 1 })
  assert.deepEqual(index.countUnder(Uri.file('/ws/src')), count)
  assert.equal(index.isEmptyFolder(Uri.file('/ws/src/void')), true)
  assert.equal(index.isEmptyFolder(Uri.file('/ws/a.txt')), false)
})

await test('rebuild: takes no unreadable or excluded folder for an empty one', async () => {
  const index = new EmptyItemIndex()
  fake.addFolder('/ws/src/locked')
  fake.addFolder('/ws/node_modules/void')
  fake.fail('/ws/src/locked', 'NoPermissions')
  await index.rebuild(false)
  assert.deepEqual(index.total, { fileCount: 4, folderCount: 0 })
})

await test('rebuild: an empty workspace folder is no empty folder', async () => {
  const index = new EmptyItemIndex()
  fake.setFolderList(['/bare'])
  await index.rebuild(false)
  assert.deepEqual(index.total, { fileCount: 0, folderCount: 0 })
})

await test('update: an empty file replaced by an empty folder: counted as a folder', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.remove('/ws/a.txt')
  fake.addFolder('/ws/a.txt')
  await index.update(Uri.file('/ws/a.txt'), true)
  assert.deepEqual(index.total, { fileCount: 3, folderCount: 1 })
})

await test('update: a deleted empty folder leaves the counts', async () => {
  const index = new EmptyItemIndex()
  fake.addFolder('/ws/src/void')
  await index.rebuild(false)
  fake.remove('/ws/src/void')
  await index.update(Uri.file('/ws/src/void'), false)
  assert.deepEqual(index.total, { fileCount: 4, folderCount: 0 })
})

await test('updateFolder: names the folder and those above it when it turns empty', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.remove('/ws/clean/x.txt')
  const changedList = await index.updateFolder(Uri.file('/ws/clean'))
  assert.deepEqual(readPathList(changedList), ['/ws', '/ws/clean'])
  assert.deepEqual(await index.updateFolder(Uri.file('/ws/clean')), [])
})

await test('updateFolder: a folder with only an excluded file in it is not empty', async () => {
  const index = new EmptyItemIndex()
  fake.addFolder('/ws/void')
  await index.rebuild(false)
  fake.addFile('/ws/void/.git', 'text')
  await index.updateFolder(Uri.file('/ws/void'))
  assert.equal(index.isEmptyFolder(Uri.file('/ws/void')), false)
})

await test('updateFolder: ignores excluded folders, and those outside the workspace', async () => {
  const index = new EmptyItemIndex()
  fake.addFolder('/ws/node_modules/void')
  fake.addFolder('/elsewhere')
  await index.rebuild(false)
  assert.deepEqual(
    await index.updateFolder(Uri.file('/ws/node_modules/void')),
    []
  )
  assert.deepEqual(await index.updateFolder(Uri.file('/elsewhere')), [])
})

await test('update: a file gaining content: returns the folders above it, counted down', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.addFile('/ws/src/deep/e1.txt', 'now full')
  const changedList = await index.update(Uri.file('/ws/src/deep/e1.txt'), false)
  assert.deepEqual(readPathList(changedList), [
    '/ws',
    '/ws/src',
    '/ws/src/deep',
  ])
  assert.deepEqual(readCountMap(index, ['/ws', '/ws/src/deep']), {
    '/ws': 3,
    '/ws/src/deep': 1,
  })
})

await test('update: a file becoming empty: counted up', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.addFile('/ws/full.txt', '')
  const changedList = await index.update(Uri.file('/ws/full.txt'), false)
  assert.deepEqual(readPathList(changedList), ['/ws'])
  assert.equal(index.countUnder(Uri.file('/ws')).fileCount, 5)
})

await test('update: a change that changes nothing: no folders', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  assert.deepEqual(await index.update(Uri.file('/ws/full.txt'), false), [])
  assert.deepEqual(await index.update(Uri.file('/ws/a.txt'), false), [])
})

await test('update: a deleted folder: its files leave the counts', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.remove('/ws/src/deep')
  const changedList = await index.update(Uri.file('/ws/src/deep'), false)
  assert.deepEqual(readPathList(changedList), [
    '/ws',
    '/ws/src',
    '/ws/src/deep',
  ])
  assert.deepEqual(readCountMap(index, ['/ws', '/ws/src', '/ws/src/deep']), {
    '/ws': 2,
    '/ws/src': 0,
    '/ws/src/deep': 0,
  })
})

await test('update: a folder moved in as one event: counted whole', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.addFile('/ws/moved/in/z.txt')
  fake.addFile('/ws/moved/y.txt')
  const changedList = await index.update(Uri.file('/ws/moved'), true)
  assert.deepEqual(readPathList(changedList), [
    '/ws',
    '/ws/moved',
    '/ws/moved/in',
  ])
  assert.deepEqual(readCountMap(index, ['/ws/moved', '/ws/moved/in']), {
    '/ws/moved': 2,
    '/ws/moved/in': 1,
  })
})

await test('update: a folder that only changed: not rescanned', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.addFile('/ws/clean/new.txt')
  assert.deepEqual(await index.update(Uri.file('/ws/clean'), false), [])
})

await test('update: ignores paths under an excluded folder, and outside the workspace', async () => {
  const index = new EmptyItemIndex()
  await index.rebuild(false)
  fake.addFile('/ws/node_modules/pkg/new.js')
  assert.deepEqual(
    await index.update(Uri.file('/ws/node_modules/pkg/new.js'), true),
    []
  )
  assert.deepEqual(await index.update(Uri.file('/elsewhere/e.txt'), true), [])
})

await test('clear: forgets every count and stops a scan under way, which reports nothing', async () => {
  const index = new EmptyItemIndex()
  const scan = index.rebuild(false)
  index.clear()
  assert.equal(await scan, undefined)
  assert.equal(index.countUnder(Uri.file('/ws')).fileCount, 0)
})

await test('clear: a scan under way looks at no further file', async () => {
  const index = new EmptyItemIndex()
  addManyFile('')
  let statCount = 0
  fake.onStat((filePath) => {
    if (!filePath.startsWith('/ws/many/')) {
      return
    }
    statCount += 1
    if (statCount === 1) {
      index.clear()
    }
  })
  await index.rebuild(false)
  assert.ok(
    statCount <= scanConcurrency,
    `${String(statCount)} statted after the clear`
  )
})
