type GlobStep = Readonly<{ next: number; source: string }>

const regExpSpecial = /[\\^$.*+?()[\]{}|]/gu

function findMatchingBrace(glob: string, open: number): number {
  let depth = 0
  for (let index = open; index < glob.length; index += 1) {
    const char = glob[index]
    if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
      if (depth === 0) {
        return index
      }
    }
  }
  return -1
}

function splitTopLevel(body: string): string[] {
  const partList: string[] = []
  let depth = 0
  let start = 0
  for (let index = 0; index < body.length; index += 1) {
    const char = body[index]
    if (char === '{') {
      depth += 1
    } else if (char === '}') {
      depth -= 1
    } else if (char === ',' && depth === 0) {
      partList.push(body.slice(start, index))
      start = index + 1
    }
  }
  partList.push(body.slice(start))
  return partList
}

function readStarStep(glob: string, index: number): GlobStep {
  if (glob[index + 1] !== '*') {
    return { next: index + 1, source: '[^/]*' }
  }
  if (glob[index + 2] === '/') {
    return { next: index + 3, source: '(?:.*/)?' }
  }
  return { next: index + 2, source: '.*' }
}

function readSetStep(glob: string, index: number): GlobStep | undefined {
  const close = glob.indexOf(']', index + 2)
  if (close === -1) {
    return undefined
  }
  const body = glob.slice(index + 1, close).replaceAll('\\', '\\\\')
  if (body.startsWith('!')) {
    return { next: close + 1, source: `[^${body.slice(1)}]` }
  }
  if (body.startsWith('^')) {
    return { next: close + 1, source: `[\\${body}]` }
  }
  return { next: close + 1, source: `[${body}]` }
}

function readLiteralStep(glob: string, index: number): GlobStep {
  const char = glob[index] ?? ''
  return {
    next: index + 1,
    source: char.replaceAll(regExpSpecial, String.raw`\$&`),
  }
}

function convertGlobToSource(glob: string): string {
  let source = ''
  let index = 0
  while (index < glob.length) {
    const step = readStep(glob, index)
    source += step.source
    index = step.next
  }
  return source
}

function readBraceStep(glob: string, index: number): GlobStep | undefined {
  const close = findMatchingBrace(glob, index)
  if (close === -1) {
    return undefined
  }
  const choiceList = splitTopLevel(glob.slice(index + 1, close))
  return {
    next: close + 1,
    source: `(?:${choiceList.map(convertGlobToSource).join('|')})`,
  }
}

function readStep(glob: string, index: number): GlobStep {
  const char = glob[index]
  if (char === '*') {
    return readStarStep(glob, index)
  }
  if (char === '/' && glob.slice(index) === '/**') {
    return { next: glob.length, source: '(?:/.*)?' }
  }
  if (char === '?') {
    return { next: index + 1, source: '[^/]' }
  }
  if (char === '[') {
    return readSetStep(glob, index) ?? readLiteralStep(glob, index)
  }
  if (char === '{') {
    return readBraceStep(glob, index) ?? readLiteralStep(glob, index)
  }
  return readLiteralStep(glob, index)
}

function globToRegExp(glob: string): RegExp {
  return new RegExp(`^${convertGlobToSource(glob)}$`, 'u')
}

export { globToRegExp }
