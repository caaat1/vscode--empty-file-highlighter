import type { Linter } from 'eslint'
import {
  type Project,
  buildLayerList,
  buildProject,
  extendRuleEntry,
  fileCode,
  pluginNNamespace,
  pluginTypescriptEslintFile,
  pluginTypescriptEslintLayer,
} from '@fibber/eslint-config-taut'

import packageJson from './package.json' with { type: 'json' }

const ruleReadonly = '@typescript-eslint/prefer-readonly-parameter-types'
const readonlyRecord = pluginTypescriptEslintLayer.decision.find(
  (decision) => decision.rule === ruleReadonly
)
if (readonlyRecord?.kind !== 'relaxation') {
  throw new Error(`${ruleReadonly}: no relaxation in the TypeScript layer`)
}
const vscodeTypeMutable = ['ExtensionContext']

const shownTextMessage = 'Shown text belongs in src/message.ts'

const shownTextMessageMethod = 'show(?:Error|Information|Warning)Message'

const shownTextOutputMethod =
  'appendLine|createOutputChannel|debug|error|info|trace|warn'

const shownTextValue =
  ':matches(BinaryExpression[operator="+"], Literal, TemplateLiteral)'

function selectShownTextCall(method: string): string {
  return `CallExpression[callee.property.name=/^(?:${method})$/]`
}

function selectShownTextArgument(method: string): string {
  return `${selectShownTextCall(method)} > ${shownTextValue}`
}

function selectShownTextOption(method: string, key: string): string {
  const property = `Property[key.name=/^(?:${key})$/]`
  return `${selectShownTextCall(method)} ${property} > ${shownTextValue}`
}

const shownTextSelectorList = [
  selectShownTextArgument(shownTextOutputMethod),
  selectShownTextArgument(shownTextMessageMethod),
  selectShownTextOption(shownTextMessageMethod, 'detail'),
  selectShownTextOption(
    'showInputBox|showQuickPick',
    'placeHolder|prompt|title'
  ),
  `NewExpression[callee.name="FileDecoration"] > ${shownTextValue}`,
]

const taut: Project = buildProject({
  decision: [
    {
      decided: '2026-12-23',
      files: [...fileCode],
      kind: 'policy',
      options: shownTextSelectorList.map((selector) => ({
        message: shownTextMessage,
        selector,
      })),
      reason:
        'the text a person reads stays in one module, ' +
        'where its wording is reviewed as a whole (user, 2026-12-23)',
      rule: 'no-restricted-syntax',
    },
    {
      decided: '2026-12-23',
      entry: extendRuleEntry(readonlyRecord.entry, {
        allow: [
          { from: 'package', name: vscodeTypeMutable, package: 'vscode' },
        ],
      }),
      files: [...pluginTypescriptEslintFile],
      kind: 'relaxation',
      lesson: 'readonly can reach only as deep as the types the code owns',
      reason:
        'VS Code hands the extension its own types, which are mutable and ' +
        'cannot be wrapped; each one the extension takes is named here',
      rule: ruleReadonly,
    },
    {
      decided: '2026-12-24',
      entry: [
        'error',
        {
          allowExperimental: false,
          ignores: [
            'test.mock.timers',
            'test.mock.timers.enable',
            'test.mock.timers.reset',
            'test.mock.timers.tick',
          ],
        },
      ],
      files: ['src/extension.test.ts'],
      kind: 'relaxation',
      lesson:
        'an exception can name the calls it allows ' +
        'and keep the rule for all others',
      reason:
        'the tests skip the batch delay with the mocked timers, experimental ' +
        'until Node 23.1 yet working on the Node 22.15.1 of VS Code 1.101',
      rule: 'n/no-unsupported-features/node-builtins',
    },
    {
      decided: '2026-12-24',
      entry: 'off',
      files: ['src/extension.ts'],
      kind: 'relaxation',
      lesson:
        'a rule that matches a name alone also reports ' +
        'an unrelated class of the same name',
      reason:
        'the EventEmitter here is the one of VS Code, whose events ' +
        'EventTarget cannot give; the rule matches the name, exempts only ' +
        'a fixed list of packages without vscode, and has no option to add ' +
        'one (user, 2026-12-24)',
      rule: 'unicorn/prefer-event-target',
    },
    {
      decided: '2026-12-24',
      entry: ['error', { checkSiblingsOnly: true }],
      files: ['changelog.md'],
      kind: 'relaxation',
      lesson:
        'a format that repeats its section names under every entry needs ' +
        'them unique within the entry, not across the file',
      reason:
        'Keep a Changelog gives every version its own Added, Changed and ' +
        'Fixed sections; checking siblings only still catches a section ' +
        'doubled within one version (user, 2026-12-24)',
      rule: 'markdown/no-duplicate-headings',
    },
    {
      decided: '2026-12-24',
      entry: 'off',
      files: ['test/fake/vscode.ts'],
      kind: 'relaxation',
      lesson:
        'a file standing in for a whole module has to export ' +
        'all that the module does',
      reason:
        'the tests resolve the one module vscode to this file, whose only ' +
        'job is to gather the parts of the fake; it never reaches the ' +
        'extension (user, 2026-12-24)',
      rule: 'import-x/avoid-barrel-files',
    },
    {
      decided: '2026-12-24',
      entry: [
        'error',
        { allowExperimental: false, ignores: ['module.registerHooks'] },
      ],
      files: ['test/setup/register.ts'],
      kind: 'relaxation',
      lesson:
        'experimental has degrees: a call that Node calls a release ' +
        'candidate elsewhere is a smaller risk than its label here says',
      reason:
        'the module vscode exists only inside VS Code, so the tests resolve ' +
        'it to their fake through this hook, experimental in Node 22 and a ' +
        'release candidate in Node 24; only the tests use it ' +
        '(user, 2026-12-24)',
      rule: 'n/no-unsupported-features/node-builtins',
    },
    {
      decided: '2026-12-24',
      entry: [
        'error',
        {
          bundledDependencies: false,
          devDependencies: true,
          includeInternal: true,
          includeTypes: true,
          optionalDependencies: false,
          peerDependencies: true,
        },
      ],
      files: ['tool/vsix/write/script.ts'],
      kind: 'relaxation',
      lesson:
        'a dependency rule asks who will run the file; ' +
        'for the packager that is the developer',
      reason:
        'the VSIX writer runs only where the extension is developed, so its ' +
        'devDependencies are installed, and the files list keeps it out of ' +
        'the VSIX (user, 2026-12-24)',
      rule: 'import-x/no-extraneous-dependencies',
    },
  ],
  layer: buildLayerList({ engines: packageJson.engines.node }),
})

const config: Linter.Config[] = [
  {
    ignores: ['out/', 'vsix/'],
  },
  ...taut.config,
  {
    name: 'project/environment/vscode',
    settings: {
      'import-x/core-modules': ['vscode'],
      [pluginNNamespace]: { allowModules: ['vscode'] },
    },
  },
]

export { taut }
export default config
