async function runLimited<T_Item>(
  itemList: readonly T_Item[],
  limit: number,
  task: (item: T_Item) => Promise<undefined>
): Promise<undefined> {
  const iterator = itemList.values()
  async function work(): Promise<undefined> {
    for (const item of iterator) {
      await task(item)
    }
  }
  await Promise.all(
    Array.from({ length: Math.min(limit, itemList.length) }, work)
  )
}

export { runLimited }
