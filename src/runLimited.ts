import { Gate } from './gate.ts'

async function runLimited<T_Item>(
  itemList: readonly T_Item[],
  limit: number,
  task: (item: T_Item) => Promise<undefined>
): Promise<undefined> {
  const gate = new Gate(limit)
  await Promise.all(
    itemList.map(async (item) => {
      await gate.run(async () => {
        await task(item)
      })
    })
  )
}

export { runLimited }
