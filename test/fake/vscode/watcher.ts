import { FakeListenerRegistry } from './event.ts'
import { FakeState } from './state.ts'
import type { FakeWatcher } from './type.ts'
import type { Uri } from './uri.ts'

function createFileSystemWatcher(glob: string): FakeWatcher {
  const change = new FakeListenerRegistry<Readonly<Uri>>()
  const create = new FakeListenerRegistry<Readonly<Uri>>()
  const remove = new FakeListenerRegistry<Readonly<Uri>>()
  const registryMap = new Map([
    ['change', change],
    ['create', create],
    ['delete', remove],
  ])
  const { current: state } = FakeState
  const watcher: FakeWatcher = {
    dispose: (): void => {
      state.watcherRegistry.remove(watcher)
    },
    emit: (kind, uri) => {
      registryMap.get(kind)?.notify(uri)
    },
    glob,
    onDidChange: change.event,
    onDidCreate: create.event,
    onDidDelete: remove.event,
  }
  state.watcherRegistry.register(watcher)
  return watcher
}

export { createFileSystemWatcher }
