import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { beforeEach, describe, it } from 'node:test'
import { Uri } from 'vscode'

import manifest from '../package.json' with { type: 'json' }
import { fake } from '../test/fake/vscode.ts'

import {
  type Emptiness,
  readEmptiness,
  whitespaceScanMaxByteCount,
} from './emptiness.ts'

type EmptinessCase = readonly [string, Uint8Array | string]

const bom = String.fromCodePoint(0xfe_ff)

const noBreakSpace = String.fromCodePoint(0xa0)

const zeroWidthSpace = String.fromCodePoint(0x20_0b)

function encodeUtf16Le(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(bom + text, 'utf16le'))
}

function encodeUtf16Be(text: string): Uint8Array {
  return new Uint8Array(Buffer.from(bom + text, 'utf16le').swap16())
}

async function readEmptinessOf(
  content: Uint8Array | string,
  whitespaceOnly: boolean
): Promise<Emptiness | undefined> {
  const byteList =
    typeof content === 'string' ? new TextEncoder().encode(content) : content
  fake.addFile('/ws/f', byteList)
  return await readEmptiness(Uri.file('/ws/f'), byteList.length, whitespaceOnly)
}

const whitespaceCaseList: readonly EmptinessCase[] = [
  ['one line break', '\n'],
  ['Windows line breaks', '\r\n\r\n'],
  ['spaces and tabs', ' \t  \t'],
  ['a UTF-8 byte order mark', bom],
  ['a no-break space', noBreakSpace],
  ['UTF-16 LE line breaks', encodeUtf16Le('\n\n')],
  ['UTF-16 BE line breaks', encodeUtf16Be('\n')],
  ['spaces up to the size limit', ' '.repeat(whitespaceScanMaxByteCount)],
]

const contentCaseList: readonly EmptinessCase[] = [
  ['a letter', 'a'],
  ['a letter among blanks', '\n a \n'],
  ['bytes that are not UTF-8', Uint8Array.from([0x20, 0xc3])],
  ['a NUL byte', Uint8Array.from([0])],
  ['a zero-width space, which is no whitespace', zeroWidthSpace],
]

describe('readEmptiness', () => {
  beforeEach(() => {
    fake.reset()
  })

  it('counts a 0-byte file as empty without reading it, whitespace on or off', async () => {
    assert.equal(await readEmptinessOf('', false), 'empty')
    assert.equal(await readEmptinessOf('', true), 'empty')
    assert.equal(fake.countMap.readFile, 0)
  })

  describe('with whitespaceOnly', () => {
    for (const [label, content] of whitespaceCaseList) {
      it(`counts ${label} as whitespace`, async () => {
        assert.equal(await readEmptinessOf(content, true), 'whitespace')
      })
    }

    for (const [label, content] of contentCaseList) {
      it(`does not count ${label}`, async () => {
        assert.equal(await readEmptinessOf(content, true), undefined)
      })
    }

    it('does not read, nor count, a file over the size limit', async () => {
      const content = ' '.repeat(whitespaceScanMaxByteCount + 1)
      assert.equal(await readEmptinessOf(content, true), undefined)
      assert.equal(fake.countMap.readFile, 0)
    })
  })

  it('without whitespaceOnly, does not read, nor count, whitespace', async () => {
    assert.equal(await readEmptinessOf('\n', false), undefined)
    assert.equal(fake.countMap.readFile, 0)
  })

  it('has the size limit that the setting and the readme name', async () => {
    const limit = ` ${String(whitespaceScanMaxByteCount / 1024)} KiB`
    const description =
      manifest.contributes.configuration.properties['emptyFiles.whitespaceOnly']
        .markdownDescription
    assert.ok(description.includes(limit), description)
    const readme = await readFile(
      new URL('../readme.md', import.meta.url),
      'utf8'
    )
    assert.ok(readme.includes(limit))
  })
})
