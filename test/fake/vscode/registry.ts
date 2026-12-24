import type { FakeDisposable } from './type.ts'

class FakeRegistry<T_Item> {
  readonly #itemSet = new Set<T_Item>()

  public get itemList(): readonly T_Item[] {
    return [...this.#itemSet]
  }

  public clear(): void {
    this.#itemSet.clear()
  }

  public register(item: T_Item): FakeDisposable {
    this.#itemSet.add(item)
    return {
      dispose: (): void => {
        this.remove(item)
      },
    }
  }

  public remove(item: T_Item): void {
    this.#itemSet.delete(item)
  }
}

export { FakeRegistry }
