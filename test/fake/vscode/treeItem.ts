import type { Uri } from './uri.ts'

class TreeItem {
  public command: unknown = undefined

  public description: unknown = undefined

  public iconPath: unknown = undefined

  public id: string | undefined = undefined

  public readonly resourceUri: Readonly<Uri>

  public constructor(resourceUri: Readonly<Uri>) {
    this.resourceUri = resourceUri
  }
}

export { TreeItem }
