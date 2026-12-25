import { FakeCounter } from './counter.ts'
import { FakeListenerRegistry } from './event.ts'
import { FakeRegistry } from './registry.ts'
import type {
  FakeConfigChangeEvent,
  FakeEntry,
  FakeOutputChannel,
  FakeSetting,
  FakeWatcher,
  FakeWorkspaceFolder,
} from './type.ts'
import type { FakeTreeView } from './treeView.ts'

class FakeState {
  static #current: FakeState | undefined

  public readonly channelRegistry = new FakeRegistry<FakeOutputChannel>()

  public readonly configListenerRegistry =
    new FakeListenerRegistry<FakeConfigChangeEvent>()

  public readonly counter = new FakeCounter()

  public readonly entryMap = new Map<string, FakeEntry>()

  public readonly failureMap = new Map<string, string>()

  public readonly firedListMap = new Map<unknown, readonly unknown[]>()

  public readonly folderListenerRegistry = new FakeListenerRegistry<unknown>()

  public readonly folderMap = new Map<string, FakeWorkspaceFolder>()

  public readonly providerRegistry = new FakeRegistry<unknown>()

  public readonly settingMap = new Map<string, FakeSetting>()

  public readonly statListenerRegistry = new FakeListenerRegistry<string>()

  public readonly treeViewRegistry = new FakeRegistry<FakeTreeView>()

  public readonly watcherRegistry = new FakeRegistry<FakeWatcher>()

  public static get current(): FakeState {
    FakeState.#current ??= new FakeState()
    return FakeState.#current
  }

  public static reset(): void {
    FakeState.#current = new FakeState()
  }
}

export { FakeState }
