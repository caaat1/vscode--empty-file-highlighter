import { FakeState } from './state.ts'
import { FakeTreeView } from './treeView.ts'
import type {
  FakeDisposable,
  FakeOutputChannel,
  FakeOutputLine,
  FakeOutputWriter,
  FakeTreeViewOption,
} from './type.ts'

function createOutputChannel(name: string, option: unknown): FakeOutputChannel {
  const { current: state } = FakeState
  const lineList: FakeOutputLine[] = []
  function createWriter(level: string): FakeOutputWriter {
    function write(value: FakeOutputLine['value']): void {
      lineList.push({ level, value })
    }
    return write
  }
  const channel: FakeOutputChannel = {
    debug: createWriter('debug'),
    dispose: (): void => {
      state.channelRegistry.remove(channel)
    },
    error: createWriter('error'),
    info: createWriter('info'),
    lineList,
    name,
    option,
    trace: createWriter('trace'),
    warn: createWriter('warn'),
  }
  state.channelRegistry.register(channel)
  return channel
}

function createTreeView(
  id: string,
  { treeDataProvider }: FakeTreeViewOption
): FakeTreeView {
  const { current: state } = FakeState
  const view = new FakeTreeView(id, treeDataProvider, () => {
    state.treeViewRegistry.remove(view)
  })
  state.treeViewRegistry.register(view)
  return view
}

function registerFileDecorationProvider(provider: unknown): FakeDisposable {
  return FakeState.current.providerRegistry.register(provider)
}

export { createOutputChannel, createTreeView, registerFileDecorationProvider }
