import assert from 'node:assert/strict'
import { test } from 'node:test'
import { Uri } from 'vscode'

import { PendingBatch, readParentList } from './pendingBatch.ts'

const uri = Uri.file('/ws/a/e.txt')

await test('take: gives each URI once, then starts afresh', () => {
  const batch = new PendingBatch()
  batch.add(uri, 'change')
  batch.add(uri, 'change')
  assert.deepEqual(batch.take(), [
    { isCreated: false, isParentChanged: false, uri },
  ])
  assert.deepEqual(batch.take(), [])
})

await test('add: a later change keeps the creation before it', () => {
  const batch = new PendingBatch()
  batch.add(uri, 'create')
  batch.add(uri, 'change')
  assert.deepEqual(batch.take(), [
    { isCreated: true, isParentChanged: true, uri },
  ])
})

await test('add: a later change keeps the deletion before it', () => {
  const batch = new PendingBatch()
  batch.add(uri, 'delete')
  batch.add(uri, 'change')
  assert.deepEqual(batch.take(), [
    { isCreated: false, isParentChanged: true, uri },
  ])
})

await test('readParentList: names each folder gaining or losing an entry once', () => {
  const batch = new PendingBatch()
  batch.add(uri, 'delete')
  batch.add(Uri.file('/ws/a/new.txt'), 'create')
  batch.add(Uri.file('/ws/b/changed.txt'), 'change')
  assert.deepEqual(readParentList(batch.take()), [Uri.file('/ws/a')])
})
