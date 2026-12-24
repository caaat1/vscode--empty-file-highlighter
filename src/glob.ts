type GlobStep = Readonly<{ length: number; source: string }>

type GlobMark = Readonly<{ depth: number; index: number; mark: string }>

type GlobConverter = (glob: string) => string

type GlobChoice = Readonly<{ choiceList: readonly string[]; length: number }>

const regExpSpecial = /[$\(\)*+.?\[\\\]^\{\|\}]/gv

const bracketSpecial = /[!#$%\u{26}\(\)*+,\-.\/:;<=>?@\[\\\]^`\{\|\}~]/gv

const bracketPart = /(?<from>.)-(?<to>.)|(?<single>.)/gsv

const bracketOpen = '['

const shortestBracketHead = '[x'

function escapeBracketCharacter(character: string): string {
  return character.replaceAll(bracketSpecial, String.raw`\$&`)
}

function isReversedRange(from: string, to: string): boolean {
  return (from.codePointAt(0) ?? 0) > (to.codePointAt(0) ?? 0)
}

function convertBracketBody(body: string): string {
  return body
    .matchAll(bracketPart)
    .map(({ groups: { from = '', single = '', to = '' } = {} }) => {
      if (single !== '') {
        return escapeBracketCharacter(single)
      }
      if (isReversedRange(from, to)) {
        return ''
      }
      return `${escapeBracketCharacter(from)}-${escapeBracketCharacter(to)}`
    })
    .toArray()
    .join('')
}

function readMarkList(rest: string): readonly GlobMark[] {
  let depth = 0
  return rest
    .matchAll(/[,\{\}]/gv)
    .map(({ 0: mark, index }) => {
      if (mark === '{') {
        depth += 1
      } else if (mark === '}') {
        depth -= 1
      }
      return { depth, index, mark }
    })
    .toArray()
}

function readChoice(rest: string): GlobChoice | undefined {
  const markList = readMarkList(rest)
  const end = markList.find(({ depth }) => depth === 0)
  if (end === undefined) {
    return undefined
  }
  const commaList = markList.filter(
    ({ depth, index, mark }) => mark === ',' && depth === 1 && index < end.index
  )
  let start = 1
  const choiceList = [...commaList, end].map(({ index }) => {
    const choice = rest.slice(start, index)
    start = index + 1
    return choice
  })
  return { choiceList, length: start }
}

function readBraceStep(
  rest: string,
  convert: GlobConverter
): GlobStep | undefined {
  const choice = readChoice(rest)
  if (choice === undefined) {
    return undefined
  }
  const { choiceList, length } = choice
  const source = choiceList.map((each) => convert(each)).join('|')
  return { length, source: `(?:${source})` }
}

function readBracketStep(rest: string): GlobStep | undefined {
  const close = rest.indexOf(']', shortestBracketHead.length)
  if (close === -1) {
    return undefined
  }
  const body = rest.slice(bracketOpen.length, close)
  const length = close + 1
  if (body.startsWith('!')) {
    return { length, source: `[^${convertBracketBody(body.slice(1))}]` }
  }
  return { length, source: `[${convertBracketBody(body)}]` }
}

function readStarStep(rest: string): GlobStep {
  if (rest.startsWith('**/')) {
    return { length: '**/'.length, source: '(?:.*/)?' }
  }
  if (rest.startsWith('**')) {
    return { length: '**'.length, source: '.*' }
  }
  return { length: 1, source: String.raw`[^\/]*` }
}

function readLiteralStep(rest: string): GlobStep {
  return {
    length: 1,
    source: (rest.at(0) ?? '').replaceAll(regExpSpecial, String.raw`\$&`),
  }
}

function readWildcardStep(rest: string): GlobStep | undefined {
  if (rest === '/**') {
    return { length: rest.length, source: '(?:/.*)?' }
  }
  if (rest.startsWith('*')) {
    return readStarStep(rest)
  }
  if (rest.startsWith('?')) {
    return { length: 1, source: String.raw`[^\/]` }
  }
  return undefined
}

function readGroupStep(
  rest: string,
  convert: GlobConverter
): GlobStep | undefined {
  if (rest.startsWith(bracketOpen)) {
    return readBracketStep(rest)
  }
  if (rest.startsWith('{')) {
    return readBraceStep(rest, convert)
  }
  return undefined
}

function convertGlobToSource(glob: string): string {
  let source = ''
  let rest = glob
  while (rest !== '') {
    const step =
      readWildcardStep(rest) ??
      readGroupStep(rest, convertGlobToSource) ??
      readLiteralStep(rest)
    source += step.source
    rest = rest.slice(step.length)
  }
  return source
}

function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${convertGlobToSource(glob)}$`, 'v')
}

export { globToRegExp }
