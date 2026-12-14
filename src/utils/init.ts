import type { MountainId } from '../data/feeds'
import { mountains } from '../data/feeds'
import type { Language } from '../i18n'

export const LANGUAGE_STORAGE_KEY = 'mountaineyes-language'
export const PINNED_MOUNTAIN_KEY = 'mountaineyes-pinned-mountain'

export const getInitialMountainId = (): MountainId => {
  if (typeof window === 'undefined') {
    return 'hallasan'
  }

  const mountainId = getUrlMountainId()
  const isValidMountain = mountains.some((mountain) => mountain.id === mountainId)
  if (isValidMountain) return mountainId as MountainId

  const pinned = window.localStorage.getItem(PINNED_MOUNTAIN_KEY)
  const isPinnedValid = mountains.some((m) => m.id === pinned)
  if (isPinnedValid) return pinned as MountainId

  return 'hallasan'
}

// 주소에서 산 ID 읽기: /hallasan (검색용 개별 페이지) 또는 예전 방식 ?mountain=hallasan
export const getUrlMountainId = (): MountainId | null => {
  if (typeof window === 'undefined') return null
  const fromPath = window.location.pathname.replace(/^\/+|\/+$/g, '')
  const fromQuery = new URLSearchParams(window.location.search).get('mountain')
  const candidate = fromPath || fromQuery
  return mountains.some((m) => m.id === candidate) ? (candidate as MountainId) : null
}

export const isPinnedOnLoad = (): boolean => {
  if (typeof window === 'undefined') return false
  return window.localStorage.getItem(PINNED_MOUNTAIN_KEY) !== null
}

export const getInitialLanguage = (): Language => {
  if (typeof window === 'undefined') {
    return 'ko'
  }

  const storedLanguage = window.localStorage.getItem(LANGUAGE_STORAGE_KEY)
  if (storedLanguage === 'ko' || storedLanguage === 'en') {
    return storedLanguage
  }

  return window.navigator.language.toLowerCase().startsWith('ko') ? 'ko' : 'en'
}
