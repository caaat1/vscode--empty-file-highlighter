import { registerHooks } from 'node:module'

const vscodeFakeUrl = new URL('../fake/vscode.ts', import.meta.url).href

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === 'vscode') {
      return { shortCircuit: true, url: vscodeFakeUrl }
    }
    return nextResolve(specifier, context)
  },
})
