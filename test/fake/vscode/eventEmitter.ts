import { FakeListenerRegistry } from './event.ts'
import { FakeState } from './state.ts'
import type { FakeEvent } from './type.ts'

class EventEmitter<T_Value> {
  readonly #firedList: T_Value[] = []

  readonly #listenerRegistry = new FakeListenerRegistry<T_Value>()

  public constructor() {
    FakeState.current.firedListMap.set(this.event, this.#firedList)
  }

  public get event(): FakeEvent<T_Value> {
    return this.#listenerRegistry.event
  }

  public dispose(): void {
    this.#listenerRegistry.clear()
  }

  public fire(value: T_Value): void {
    this.#firedList.push(value)
    this.#listenerRegistry.notify(value)
  }
}

export { EventEmitter }
