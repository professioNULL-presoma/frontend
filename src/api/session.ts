import { clearCheckSession } from './checkSession'
import type { LoginData } from './auth'

const KEY = 'jipsa.session'
const RESUME_KEY = 'jipsa.session.resume'
export const SESSION_UPDATED = 'jipsa:session-updated'
export type Session = { accessToken: string; nickname: string; sessionId?: string }
type SavedLogin = { sessionId: string; nickname: string }
const previousAccessTokens = new Set<string>()

export function saveSession(data: LoginData) {
  const {
    accessToken,
    sessionId,
    user: { nickname },
  } = data
  clearCheckSession()
  previousAccessTokens.clear()
  if (sessionId) {
    // Keep only the metadata needed to resume. The refresh token stays in the HttpOnly cookie.
    localStorage.setItem(RESUME_KEY, JSON.stringify({ sessionId, nickname }))
  } else {
    localStorage.removeItem(RESUME_KEY)
  }
  sessionStorage.setItem(KEY, JSON.stringify({ accessToken, nickname, sessionId }))
}
export function loadSession(): Session | null {
  try {
    const raw = sessionStorage.getItem(KEY)
    const session = raw ? (JSON.parse(raw) as Session) : null
    if (session?.sessionId && session.sessionId !== loadSavedLogin()?.sessionId) return null
    return session
  } catch {
    return null
  }
}
export function loadSavedLogin(): SavedLogin | null {
  try {
    const raw = localStorage.getItem(RESUME_KEY)
    return raw ? (JSON.parse(raw) as SavedLogin) : null
  } catch {
    return null
  }
}
export function updateAccessToken(sessionId: string, accessToken: string) {
  const saved = loadSavedLogin()
  if (saved?.sessionId !== sessionId) return false
  const previous = loadSession()
  if (previous) previousAccessTokens.add(previous.accessToken)
  else clearCheckSession()
  sessionStorage.setItem(KEY, JSON.stringify({ ...saved, accessToken }))
  window.dispatchEvent(new Event(SESSION_UPDATED))
  return true
}
export function ownsAccessToken(session: Session, authorization: string | null) {
  if (!authorization?.startsWith('Bearer ')) return false
  const accessToken = authorization.slice(7)
  return session.accessToken === accessToken || previousAccessTokens.has(accessToken)
}
export function clearSession(sessionId = loadSession()?.sessionId) {
  if (sessionId && loadSavedLogin()?.sessionId === sessionId) localStorage.removeItem(RESUME_KEY)
  clearCheckSession()
  previousAccessTokens.clear()
  sessionStorage.removeItem(KEY)
}
