type FakeCallName = 'readDirectory' | 'readFile' | 'stat'

type FakeCountMap = Readonly<Record<'maxInFlight' | FakeCallName, number>>

class FakeCounter {
  readonly #callCountMap = new Map<FakeCallName, number>()

  #inFlight = 0

  #maxInFlight = 0

  public get countMap(): FakeCountMap {
    return {
      maxInFlight: this.#maxInFlight,
      readDirectory: this.#readCount('readDirectory'),
      readFile: this.#readCount('readFile'),
      stat: this.#readCount('stat'),
    }
  }

  public clear(): void {
    this.#callCountMap.clear()
    this.#inFlight = 0
    this.#maxInFlight = 0
  }

  public count(name: FakeCallName): void {
    this.#callCountMap.set(name, this.#readCount(name) + 1)
  }

  public async runInFlight<T_Result>(call: () => T_Result): Promise<T_Result> {
    this.#inFlight += 1
    this.#maxInFlight = Math.max(this.#maxInFlight, this.#inFlight)
    try {
      await Promise.resolve()
      return call()
    } finally {
      this.#inFlight -= 1
    }
  }

  #readCount(name: FakeCallName): number {
    return this.#callCountMap.get(name) ?? 0
  }
}

export { FakeCounter }
