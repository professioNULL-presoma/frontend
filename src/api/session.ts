import type { LoginData } from './auth'

// 세션: 탭을 닫으면 사라지는 sessionStorage 에 둔다 (뼈대 단계).
const KEY = 'jipsa.session'
export type Session = { accessToken: string; nickname: string }

export function saveSession(data: LoginData) {
  sessionStorage.setItem(
    KEY,
    JSON.stringify({ accessToken: data.accessToken, nickname: data.user.nickname }),
  )
}
export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Session) : null
  } catch {
    return null
  }
}
export function clearSession() {
  sessionStorage.removeItem(KEY)
}
