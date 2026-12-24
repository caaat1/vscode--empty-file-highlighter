class Gate {
  #freeCount: number

  #servedCount = 0

  readonly #waitingList: (() => void)[] = []

  public constructor(limit: number) {
    this.#freeCount = limit
  }

  public async run(task: () => Promise<undefined>): Promise<undefined> {
    await this.#enter()
    try {
      await task()
    } finally {
      this.#leave()
    }
  }

  async #enter(): Promise<undefined> {
    if (this.#freeCount > 0) {
      this.#freeCount -= 1
      return
    }
    const { promise, resolve } = Promise.withResolvers<undefined>()
    this.#waitingList.push(() => {
      resolve(undefined)
    })
    await promise
  }

  #leave(): void {
    const admitNext = this.#waitingList.at(this.#servedCount)
    if (admitNext === undefined) {
      this.#freeCount += 1
      return
    }
    this.#servedCount += 1
    admitNext()
  }
}

export { Gate }
