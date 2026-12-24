import assert from 'node:assert/strict'
import { test } from 'node:test'
import { setImmediate as waitForNextTurn } from 'node:timers/promises'

import { runLimited } from './runLimited.ts'

type RunRecord = Readonly<{
  maxRunningCount: number
  startedList: readonly number[]
}>

const itemList = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9] as const

async function record(limit: number): Promise<RunRecord> {
  const startedList: number[] = []
  let maxRunningCount = 0
  let runningCount = 0
  await runLimited(itemList, limit, async (item) => {
    startedList.push(item)
    runningCount += 1
    maxRunningCount = Math.max(maxRunningCount, runningCount)
    await waitForNextTurn()
    runningCount -= 1
  })
  return { maxRunningCount, startedList }
}

await test('run limited: one at a time, in order', async () => {
  assert.deepEqual(await record(1), {
    maxRunningCount: 1,
    startedList: itemList,
  })
})

await test('run limited: as many at once as the limit allows', async () => {
  assert.deepEqual(await record(3), {
    maxRunningCount: 3,
    startedList: itemList,
  })
})

await test('run limited: all at once under a higher limit', async () => {
  const { maxRunningCount } = await record(100)
  assert.equal(maxRunningCount, itemList.length)
})

await test('run limited: a failing task rejects and frees its place', async () => {
  const finishedList: number[] = []
  await assert.rejects(
    runLimited(itemList, 1, async (item) => {
      await Promise.resolve()
      if (item === 0) {
        throw new Error('first')
      }
      finishedList.push(item)
    }),
    { message: 'first' }
  )
  await waitForNextTurn()
  assert.deepEqual(finishedList, itemList.slice(1))
})
