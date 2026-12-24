import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { beforeEach, test } from 'node:test'
import { Uri } from 'vscode'

import manifest from '../package.json' with { type: 'json' }
import { fake } from '../test/fake/vscode.ts'

import {
  type Emptiness,
  readEmptiness,
  whitespaceScanMaxByteCount,
} from './emptiness.ts'

type EmptinessCase = readonly [string, readonly number[]]

const { contributes } = manifest

const {
  configuration: { properties: declared },
} = contributes

const bom = String.fromCodePoint(0xfe_ff)

const noBreakSpace = String.fromCodePoint(0xa0)

const zeroWidthSpace = String.fromCodePoint(0x20_0b)

function encodeUtf8(text: string): number[] {
  return [...Buffer.from(text, 'utf8')]
}

function encodeUtf16Le(text: string): number[] {
  return [...Buffer.from(bom + text, 'utf16le')]
}

function encodeUtf16Be(text: string): number[] {
  return [...Buffer.from(bom + text, 'utf16le').swap16()]
}

async function readEmptinessOf(
  byteList: readonly number[],
  isWhitespaceCounted: boolean
): Promise<Emptiness | undefined> {
  fake.addFile('/ws/f', Uint8Array.from(byteList))
  return await readEmptiness(
    Uri.file('/ws/f'),
    byteList.length,
    isWhitespaceCounted
  )
}

const whitespaceCaseList: readonly EmptinessCase[] = [
  ['one line break', encodeUtf8('\n')],
  ['Windows line breaks', encodeUtf8('\r\n\r\n')],
  ['spaces and tabs', encodeUtf8(' \t  \t')],
  ['a UTF-8 byte order mark', encodeUtf8(bom)],
  ['a no-break space', encodeUtf8(noBreakSpace)],
  ['UTF-16 LE line breaks', encodeUtf16Le('\n\n')],
  ['UTF-16 BE line breaks', encodeUtf16Be('\n')],
  [
    'spaces up to the size limit',
    encodeUtf8(' '.repeat(whitespaceScanMaxByteCount)),
  ],
]

const contentCaseList: readonly EmptinessCase[] = [
  ['a letter', encodeUtf8('a')],
  ['a letter among blanks', encodeUtf8('\n a \n')],
  ['bytes that are not UTF-8', [0x20, 0xc3]],
  ['a NUL byte', [0]],
  ['a zero-width space, which is no whitespace', encodeUtf8(zeroWidthSpace)],
]

beforeEach(() => {
  fake.reset()
})

await test('counts a 0-byte file as empty without reading it, whitespace on or off', async () => {
  assert.equal(await readEmptinessOf([], false), 'empty')
  assert.equal(await readEmptinessOf([], true), 'empty')
  assert.equal(fake.countMap.readFile, 0)
})

await Promise.all(
  whitespaceCaseList.map(async ([label, content]) => {
    await test(`with whitespaceOnly: counts ${label} as whitespace`, async () => {
      assert.equal(await readEmptinessOf(content, true), 'whitespace')
    })
  })
)

await Promise.all(
  contentCaseList.map(async ([label, content]) => {
    await test(`with whitespaceOnly: does not count ${label}`, async () => {
      assert.equal(await readEmptinessOf(content, true), undefined)
    })
  })
)

await test('with whitespaceOnly: does not read, nor count, a file over the size limit', async () => {
  const content = encodeUtf8(' '.repeat(whitespaceScanMaxByteCount + 1))
  assert.equal(await readEmptinessOf(content, true), undefined)
  assert.equal(fake.countMap.readFile, 0)
})

await test('without whitespaceOnly, does not read, nor count, whitespace', async () => {
  assert.equal(await readEmptinessOf(encodeUtf8('\n'), false), undefined)
  assert.equal(fake.countMap.readFile, 0)
})

await test('has the size limit that the setting and the readme name', async () => {
  const limit = ` ${String(whitespaceScanMaxByteCount / 1024)} KiB`
  const {
    'emptyFiles.whitespaceOnly': { markdownDescription: description },
  } = declared
  assert.ok(description.includes(limit), description)
  const readme = await readFile(
    new URL('../readme.md', import.meta.url),
    'utf8'
  )
  assert.ok(readme.includes(limit))
})
