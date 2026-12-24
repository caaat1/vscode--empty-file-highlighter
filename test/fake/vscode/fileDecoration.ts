class FileDecoration {
  public readonly badge: string | undefined

  public readonly color: unknown

  public propagate: unknown = undefined

  public readonly tooltip: string | undefined

  public constructor(badge?: string, tooltip?: string, color?: unknown) {
    this.badge = badge
    this.tooltip = tooltip
    this.color = color
  }
}

export { FileDecoration }
