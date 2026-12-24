type GlobMatcher = (filePath: string) => boolean

type PositionSet = Readonly<ReadonlySet<number>>

type CharacterTest = (character: string) => boolean

type GlobPart = (filePath: string, startSet: PositionSet) => PositionSet

type GlobStep = Readonly<{ length: number; part: GlobPart }>

type GlobMark = Readonly<{ depth: number; index: number; mark: string }>

type GlobReader = (glob: string) => GlobPart

type GlobChoice = Readonly<{ choiceList: readonly string[]; length: number }>

type CharacterRange = Readonly<{ from: number; to: number }>

const bracketPart = /(?<from>.)(?:-(?<to>.))?/gsv

const bracketOpen = '['

const shortestBracketHead = '[x'

function isAny(): boolean {
  return true
}

function isSeparator(character: string): boolean {
  return character === '/'
}

function isWithinSegment(character: string): boolean {
  return character !== '/'
}

function advance(
  filePath: string,
  startSet: PositionSet,
  isAccepted: CharacterTest
): PositionSet {
  const endSet = new Set<number>()
  for (const position of startSet) {
    const [character = ''] = filePath.slice(position)
    if (character !== '' && isAccepted(character)) {
      endSet.add(position + character.length)
    }
  }
  return endSet
}

function extend(
  filePath: string,
  startSet: PositionSet,
  isAccepted: CharacterTest
): PositionSet {
  const endSet = new Set(startSet)
  let position = 0
  for (const character of filePath) {
    const isReached = endSet.has(position)
    position += character.length
    if (isReached && isAccepted(character)) {
      endSet.add(position)
    }
  }
  return endSet
}

function createCharacterPart(isAccepted: CharacterTest): GlobPart {
  function matchCharacter(
    filePath: string,
    startSet: PositionSet
  ): PositionSet {
    return advance(filePath, startSet, isAccepted)
  }
  return matchCharacter
}

function matchSegmentRest(
  filePath: string,
  startSet: PositionSet
): PositionSet {
  return extend(filePath, startSet, isWithinSegment)
}

function matchAnything(filePath: string, startSet: PositionSet): PositionSet {
  return extend(filePath, startSet, isAny)
}

function matchLeadingFolder(
  filePath: string,
  startSet: PositionSet
): PositionSet {
  const endSet = new Set(startSet)
  let separator = filePath.indexOf('/', Math.min(...startSet))
  while (separator !== -1) {
    endSet.add(separator + 1)
    separator = filePath.indexOf('/', separator + 1)
  }
  return endSet
}

function matchContent(filePath: string, startSet: PositionSet): PositionSet {
  const insideSet = advance(filePath, startSet, isSeparator)
  return new Set([...startSet, ...matchAnything(filePath, insideSet)])
}

function createSequencePart(partList: readonly GlobPart[]): GlobPart {
  function matchSequence(filePath: string, startSet: PositionSet): PositionSet {
    let reachedSet = startSet
    for (const part of partList) {
      if (reachedSet.size === 0) {
        return reachedSet
      }
      reachedSet = part(filePath, reachedSet)
    }
    return reachedSet
  }
  return matchSequence
}

function createChoicePart(partList: readonly GlobPart[]): GlobPart {
  function matchChoice(filePath: string, startSet: PositionSet): PositionSet {
    return new Set(partList.flatMap((part) => [...part(filePath, startSet)]))
  }
  return matchChoice
}

function readCodePoint(character: string): number {
  return character.codePointAt(0) ?? 0
}

function createRange(from: string, to: string): CharacterRange {
  return { from: readCodePoint(from), to: readCodePoint(to) }
}

function readRangeList(body: string): readonly CharacterRange[] {
  return body
    .matchAll(bracketPart)
    .map(({ groups: { from = '', to = '' } = {} }) => {
      if (to === '') {
        return createRange(from, from)
      }
      return createRange(from, to)
    })
    .toArray()
}

function createRangeTest(body: string): CharacterTest {
  const rangeList = readRangeList(body)
  function isListed(character: string): boolean {
    const codePoint = readCodePoint(character)
    return rangeList.some(
      ({ from, to }) => from <= codePoint && codePoint <= to
    )
  }
  return isListed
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

function readBraceStep(rest: string, read: GlobReader): GlobStep | undefined {
  const choice = readChoice(rest)
  if (choice === undefined) {
    return undefined
  }
  const { choiceList, length } = choice
  return {
    length,
    part: createChoicePart(choiceList.map((each) => read(each))),
  }
}

function readBracketStep(rest: string): GlobStep | undefined {
  const close = rest.indexOf(']', shortestBracketHead.length)
  if (close === -1) {
    return undefined
  }
  const body = rest.slice(bracketOpen.length, close)
  const length = close + 1
  if (body.startsWith('!')) {
    const isListed = createRangeTest(body.slice(1))
    return {
      length,
      part: createCharacterPart((character) => !isListed(character)),
    }
  }
  return { length, part: createCharacterPart(createRangeTest(body)) }
}

function readStarStep(rest: string): GlobStep {
  if (rest.startsWith('**/')) {
    return { length: '**/'.length, part: matchLeadingFolder }
  }
  if (rest.startsWith('**')) {
    return { length: '**'.length, part: matchAnything }
  }
  return { length: 1, part: matchSegmentRest }
}

function readLiteralStep(rest: string): GlobStep {
  const [expected = ''] = rest
  return {
    length: expected.length,
    part: createCharacterPart((character) => character === expected),
  }
}

function readWildcardStep(rest: string): GlobStep | undefined {
  if (rest === '/**') {
    return { length: rest.length, part: matchContent }
  }
  if (rest.startsWith('*')) {
    return readStarStep(rest)
  }
  if (rest.startsWith('?')) {
    return { length: 1, part: createCharacterPart(isWithinSegment) }
  }
  return undefined
}

function readGroupStep(rest: string, read: GlobReader): GlobStep | undefined {
  if (rest.startsWith(bracketOpen)) {
    return readBracketStep(rest)
  }
  if (rest.startsWith('{')) {
    return readBraceStep(rest, read)
  }
  return undefined
}

function readGlob(glob: string): GlobPart {
  const partList: GlobPart[] = []
  let rest = glob
  while (rest !== '') {
    const { length, part } =
      readWildcardStep(rest) ??
      readGroupStep(rest, readGlob) ??
      readLiteralStep(rest)
    partList.push(part)
    rest = rest.slice(length)
  }
  return createSequencePart(partList)
}

function createGlobMatcher(glob: string): GlobMatcher {
  const part = readGlob(glob)
  function isMatching(filePath: string): boolean {
    return part(filePath, new Set([0])).has(filePath.length)
  }
  return isMatching
}

export { type GlobMatcher, createGlobMatcher }
