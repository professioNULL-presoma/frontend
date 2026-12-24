import { loadSavedLogin, loadSession, ownsAccessToken, updateAccessToken } from './session'

/** 백엔드 API 기본 경로. 개발은 Vite 프록시(/api), 배포는 VITE_API_BASE_URL 로 바꾼다. */
const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api'

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    /** 서버가 공통 오류 형식으로 보낸 코드 (예: INVALID_CREDENTIALS) */
    readonly code?: string,
    /** 서버가 보낸 사용자용 문구 */
    readonly serverMessage?: string,
  ) {
    super(message)
    this.name = 'ApiError'
  }
}

type ErrorFields = { code?: unknown; message?: unknown }
type ErrorResponse = ErrorFields & { error?: ErrorFields | null }

async function send<T>(path: string, init?: RequestInit): Promise<T> {
  const supplied = init?.headers
  const headers =
    supplied instanceof Headers || Array.isArray(supplied)
      ? Object.fromEntries(new Headers(supplied))
      : supplied
  const res = await fetch(`${BASE}${path}`, {
    ...init,
    headers: { Accept: 'application/json', ...headers },
  })
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as ErrorResponse | null
    const error = body?.error ?? body
    const code = typeof error?.code === 'string' ? error.code : undefined
    const message = typeof error?.message === 'string' ? error.message : undefined
    throw new ApiError(
      res.status,
      `${init?.method ?? 'GET'} ${path} → ${res.status}`,
      code,
      message,
    )
  }
  // 204 No Content (예: DELETE) 는 본문이 없다
  if (res.status === 204) return undefined as T
  return (await res.json()) as T
}
const refreshInFlight = new Map<string, Promise<string | null>>()

export function withSessionLock<T>(run: () => Promise<T>): Promise<T> {
  // A duplicated tab has its own access token but shares the rotating cookie.
  return navigator.locks ? navigator.locks.request('jipsa-session-cookie', run) : run()
}

export function refreshSession(sessionId: string): Promise<string | null> {
  const inFlight = refreshInFlight.get(sessionId)
  if (inFlight) return inFlight
  const refresh = withSessionLock(async () => {
    if (loadSavedLogin()?.sessionId !== sessionId) return null
    try {
      const { data } = await send<{ data: { accessToken: string } }>('/v1/sessions/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ sessionId }),
      })
      return updateAccessToken(sessionId, data.accessToken) ? data.accessToken : null
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return null
      throw error
    }
  }).finally(() => refreshInFlight.delete(sessionId))
  refreshInFlight.set(sessionId, refresh)
  return refresh
}

export async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers)
  const authorization = headers.get('Authorization')
  const session = loadSession()
  const sessionId =
    session && ownsAccessToken(session, authorization) ? session.sessionId : undefined
  if (session && sessionId && authorization !== `Bearer ${session.accessToken}`) {
    headers.set('Authorization', `Bearer ${session.accessToken}`)
    init = { ...init, headers }
  }
  try {
    return await send<T>(path, init)
  } catch (error) {
    if (
      !(error instanceof ApiError) ||
      error.status !== 401 ||
      error.code !== 'TOKEN_EXPIRED' ||
      !sessionId ||
      init?.signal?.aborted
    )
      throw error
    const latest = loadSession()
    if (latest?.sessionId !== sessionId) throw error
    const token =
      headers.get('Authorization') === `Bearer ${latest.accessToken}`
        ? await refreshSession(sessionId)
        : latest.accessToken
    if (!token || init?.signal?.aborted || loadSession()?.sessionId !== sessionId) throw error
    headers.set('Authorization', `Bearer ${token}`)
    return send<T>(path, { ...init, headers })
  }
}
