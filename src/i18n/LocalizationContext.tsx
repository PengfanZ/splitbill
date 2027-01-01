import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { isIosApp } from '../pwa/displayMode'
import {
  formatLocalizedDateTime,
  getLocalTimeZone,
  loadLocale,
  saveLocale,
  translate,
  type AppLocale,
  type Translate,
  type TranslationKey,
} from './localization'

const iosCopy: Record<AppLocale, Partial<Record<TranslationKey, string>>> = {
  en: {
    'expense.voicePermission': 'Allow microphone access for Tally in Settings or enter the expense manually.',
    'expense.voiceStartTimeout': 'The microphone didn’t start. Try again or enter the expense manually.',
    'expense.voiceUnsupported': 'Voice entry is unavailable on this device. Use Describe or Manual.',
    'receipt.formats': 'One photo · resized before sending',
    'join.eyebrow': 'Live invite',
    'join.continueTitle': 'Paste your invitation',
    'join.continueText': 'Copy the whole link from Safari or a message. Anyone with the link can edit the activity.',
    'identity.storedLocally': 'Stored only in this app',
    'identity.explanation': 'This name identifies you in your activities.',
    'activityIdentity.description': 'Choose which member represents you in this app.',
    'activityIdentity.localOnly': 'Only in this app',
    'fresh.description': 'Create a group for a trip, home, dinner, or anything you share. Activities stay on this device until you share them.',
  },
  'zh-CN': {
    'expense.voicePermission': '请在“设置”中允许 Tally 使用麦克风，或手动填写支出。',
    'expense.voiceStartTimeout': '麦克风未启动，请重试或手动填写支出。',
    'expense.voiceUnsupported': '此设备无法使用语音录入，请使用文字 AI 或手动填写。',
    'receipt.formats': '单张照片 · 发送前自动压缩',
    'join.eyebrow': '实时邀请',
    'join.continueTitle': '粘贴邀请链接',
    'join.continueText': '从 Safari 或消息中复制完整链接。任何获得链接的人都可以编辑活动。',
    'identity.storedLocally': '仅保存在此应用中',
    'identity.explanation': '这个名字代表活动中的“你”。',
    'activityIdentity.description': '选择在此应用中代表你的活动成员。',
    'activityIdentity.localOnly': '仅在此应用中',
    'fresh.description': '为旅行、合租、聚餐或其他共同开销创建活动。分享前，活动仅保存在本机。',
  },
}

type LocalizationValue = {
  locale: AppLocale
  setLocale: (locale: AppLocale) => void
  t: Translate
  timeZone: string
  formatDateTime: (value: string) => string | null
}

const fallbackLocale: AppLocale = 'en'
const fallbackTimeZone = getLocalTimeZone()
const LocalizationContext = createContext<LocalizationValue>({
  locale: fallbackLocale,
  setLocale: () => {},
  t: (key, variables) => translate(fallbackLocale, key, variables),
  timeZone: fallbackTimeZone,
  formatDateTime: value => formatLocalizedDateTime(value, fallbackLocale, fallbackTimeZone),
})

export function LocalizationProvider({ children, initialLocale }: { children: ReactNode; initialLocale?: AppLocale }) {
  const [locale, setLocaleState] = useState<AppLocale>(() => initialLocale ?? loadLocale())
  const timeZone = useMemo(() => getLocalTimeZone(), [])
  const setLocale = useCallback((nextLocale: AppLocale) => {
    setLocaleState(nextLocale)
    saveLocale(nextLocale)
  }, [])
  const appCopy = isIosApp() ? iosCopy[locale] : undefined
  const t = useCallback<Translate>((key, variables) => appCopy?.[key] ?? translate(locale, key, variables), [appCopy, locale])
  const formatDateTime = useCallback((value: string) => formatLocalizedDateTime(value, locale, timeZone), [locale, timeZone])
  const value = useMemo(() => ({ locale, setLocale, t, timeZone, formatDateTime }), [formatDateTime, locale, setLocale, t, timeZone])

  useEffect(() => {
    document.documentElement.lang = locale
    document.title = t('app.title')
  }, [locale, t])

  return <LocalizationContext.Provider value={value}>{children}</LocalizationContext.Provider>
}

export function useLocalization() {
  return useContext(LocalizationContext)
}
