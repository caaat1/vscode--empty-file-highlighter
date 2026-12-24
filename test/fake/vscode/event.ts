import { FakeRegistry } from './registry.ts'
import type { FakeDisposable, FakeEvent, FakeListener } from './type.ts'

function createEvent<T_Value>(
  registry: Readonly<FakeRegistry<FakeListener<T_Value>>>
): FakeEvent<T_Value> {
  function subscribe(listener: FakeListener<T_Value>): FakeDisposable {
    return registry.register(listener)
  }
  return subscribe
}

class FakeListenerRegistry<T_Value> extends FakeRegistry<
  FakeListener<T_Value>
> {
  public readonly event: FakeEvent<T_Value>

  public constructor() {
    super()
    this.event = createEvent(this)
  }

  public notify(value: T_Value): void {
    for (const listener of this.itemList) {
      listener(value)
    }
  }
}

export { FakeListenerRegistry }
