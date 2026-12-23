import { workspace } from 'vscode'

import { message } from './message.ts'

const settingSection = 'emptyFiles'

function readSetting(key: string): unknown {
  return workspace.getConfiguration(settingSection).get(key)
}

function readBooleanSetting(key: string, fallback: boolean): boolean {
  const value = readSetting(key)
  if (typeof value === 'boolean') {
    return value
  }
  return fallback
}

function isFolderMarkOn(): boolean {
  return readBooleanSetting('folders', true)
}

function isWhitespaceOnlyOn(): boolean {
  return readBooleanSetting('whitespaceOnly', false)
}

function readBadgeStyle(): string {
  const value = readSetting('badgeStyle')
  if (typeof value === 'string') {
    return value
  }
  return message.badge.fileDefault
}

export { isFolderMarkOn, isWhitespaceOnlyOn, readBadgeStyle, settingSection }
