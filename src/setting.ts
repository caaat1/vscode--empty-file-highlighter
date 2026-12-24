import { workspace } from 'vscode'

import { message } from './message.ts'

const settingSection = 'emptyFiles'

function isSettingOn(key: string, isOnByDefault: boolean): boolean {
  const value: unknown = workspace.getConfiguration(settingSection).get(key)
  if (typeof value === 'boolean') {
    return value
  }
  return isOnByDefault
}

function isFolderMarkOn(): boolean {
  return isSettingOn('folders', true)
}

function isWhitespaceOnlyOn(): boolean {
  return isSettingOn('whitespaceOnly', false)
}

function readBadgeStyle(): string {
  const value: unknown = workspace
    .getConfiguration(settingSection)
    .get('badgeStyle')
  if (typeof value === 'string') {
    return value
  }
  return message.badge.fileDefault
}

export { isFolderMarkOn, isWhitespaceOnlyOn, readBadgeStyle, settingSection }
