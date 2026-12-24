class FileSystemError extends Error {
  public readonly code: string

  public override readonly name = 'FileSystemError'

  public constructor(
    text: string,
    code = 'Unknown',
    options?: Readonly<ErrorOptions>
  ) {
    super(text, options)
    this.code = code
  }
}

export { FileSystemError }
