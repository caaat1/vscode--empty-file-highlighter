import { registerHooks } from 'node:module'

const vscodeFakeUrl = import.meta.resolve('../fake/vscode.ts')

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === 'vscode') {
      return { shortCircuit: true, url: vscodeFakeUrl }
    }
    return nextResolve(specifier, context)
  },
})
