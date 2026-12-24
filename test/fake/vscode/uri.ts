import path from 'node:path'

type FakeUriChange = Readonly<{ path?: string; scheme?: string }>

const uriPartCount = 2

class Uri {
  public readonly path: string

  public readonly scheme: string

  public constructor(scheme: string, filePath: string) {
    this.scheme = scheme
    this.path = filePath
  }

  public static file(filePath: string): Uri {
    return new Uri('file', filePath)
  }

  public static joinPath(
    base: Readonly<Uri>,
    ...segmentList: readonly string[]
  ): Uri {
    return base.with({ path: path.posix.join(base.path, ...segmentList) })
  }

  public static parse(value: string): Uri {
    const [scheme = '', filePath = ''] = value.split('://', uriPartCount)
    return new Uri(scheme, filePath)
  }

  public toString(): string {
    return `${this.scheme}://${this.path}`
  }

  public with(change: FakeUriChange): Uri {
    return new Uri(change.scheme ?? this.scheme, change.path ?? this.path)
  }
}

export { Uri }
