import type { FakeTreeDataProvider } from './type.ts'
import type { TreeItem } from './treeItem.ts'

class FakeTreeView {
  public description: string | undefined = undefined

  public readonly id: string

  public message: string | undefined = undefined

  readonly #provider: FakeTreeDataProvider

  readonly #release: () => void

  public constructor(
    id: string,
    provider: FakeTreeDataProvider,
    release: () => void
  ) {
    this.id = id
    this.#provider = provider
    this.#release = release
  }

  public dispose(): void {
    this.#release()
  }

  public readRowList(): readonly TreeItem[] {
    return this.#provider
      .getChildren()
      .map((element) => this.#provider.getTreeItem(element))
  }
}

export { FakeTreeView }
