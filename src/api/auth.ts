import { ApiError, request, withSessionLock } from './client'
import { currentMockConsentId } from './consents'

/**
 * 로그인: POST /api/v1/sessions (백엔드가 연동용으로 안내한 경로, 201).
 * 응답은 공통 형식 { success, data, error } 로 감싸서 온다. 토큰은 1시간(expiresIn 초) 유효.
 */
export type LoginRequest = { email: string; password: string }
export type LoginData = {
  accessToken: string
  tokenType?: string
  expiresIn?: number
  sessionId?: string
  user: { id?: string; email?: string; nickname: string }
}
type Envelope<T> =
  | { success: true; data: T; error: null }
  | { success: false; data: null; error: { code: string; message: string } }

export class AuthError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message)
    this.name = 'AuthError'
  }
}

const useMock = import.meta.env.VITE_USE_MOCK_API !== 'false'

const FALLBACK_MESSAGE: Record<string, string> = {
  INVALID_CREDENTIALS: '이메일 또는 비밀번호가 맞지 않아요.',
  EMAIL_ALREADY_EXISTS: '이미 가입된 이메일이에요.',
}

/**
 * 서버 오류를 AuthError 로 바꾼다. 서버가 보낸 code·message 를 그대로 쓰고,
 * 본문이 없으면 상태 코드로 짐작한다. 네트워크 오류 등은 그대로 던진다.
 */
function toAuthError(e: unknown, codeForStatus: string, status: number): unknown {
  if (!(e instanceof ApiError)) return e
  const code = e.code ?? (e.status === status ? codeForStatus : undefined)
  if (!code) return e
  return new AuthError(code, e.serverMessage ?? FALLBACK_MESSAGE[code] ?? '입력값을 확인해 주세요.')
}

/** 목 응답에서만 통하는 예시 계정 (실제 계정 아님) */
export const MOCK_ACCOUNT = { email: 'demo@jipsa.kr', password: 'jipsa1234' } as const

// 목 응답에서 방금 가입한 계정으로도 로그인되게 메모리에 둔다 (새로고침하면 사라짐)
const mockUsers = new Map<string, { nickname: string; password: string }>()

async function mockLogin({ email, password }: LoginRequest): Promise<Envelope<LoginData>> {
  await new Promise((r) => setTimeout(r, 400))
  if (email === MOCK_ACCOUNT.email && password === MOCK_ACCOUNT.password) {
    return {
      success: true,
      data: { accessToken: 'mock-token', user: { id: 'mock-user', nickname: '석현' } },
      error: null,
    }
  }
  const signedUp = mockUsers.get(email.toLowerCase())
  if (signedUp && signedUp.password === password) {
    return {
      success: true,
      data: { accessToken: 'mock-token', user: { nickname: signedUp.nickname } },
      error: null,
    }
  }
  return {
    success: false,
    data: null,
    error: { code: 'INVALID_CREDENTIALS', message: '이메일 또는 비밀번호가 맞지 않아요.' },
  }
}

/**
 * 회원가입: POST /api/v1/users (201). 토큰은 주지 않으므로
 * 가입 후 같은 정보로 login() 을 불러 토큰을 받는다.
 */
export type SignupRequest = {
  email: string
  password: string
  nickname: string
  /** 약관 조회(GET /v1/consent-documents?scope=signup)에서 받은 가입 문서 id */
  consentDocumentIds: string[]
}
type CreatedUser = { id: string; email: string; nickname: string; createdAt: string }

async function mockSignup({
  email,
  nickname,
  consentDocumentIds,
}: SignupRequest): Promise<Envelope<CreatedUser>> {
  await new Promise((r) => setTimeout(r, 500))
  // 백엔드처럼 지금 시행 중인 가입 약관 id 하나만 받는다
  if (
    consentDocumentIds.length !== 1 ||
    consentDocumentIds[0] !== currentMockConsentId('SIGNUP_PRIVACY')
  ) {
    return {
      success: false,
      data: null,
      error: { code: 'INVALID_CONSENT', message: '현재 시행 중인 가입 동의 문서를 확인해 주세요.' },
    }
  }
  if (email.toLowerCase() === MOCK_ACCOUNT.email) {
    return {
      success: false,
      data: null,
      error: { code: 'EMAIL_ALREADY_EXISTS', message: '이미 가입된 이메일이에요.' },
    }
  }
  return {
    success: true,
    data: { id: crypto.randomUUID(), email, nickname, createdAt: new Date().toISOString() },
    error: null,
  }
}

export async function signup(body: SignupRequest): Promise<LoginData> {
  let res: Envelope<CreatedUser>
  if (useMock) {
    res = await mockSignup(body)
    if (res.success)
      mockUsers.set(body.email.toLowerCase(), { nickname: body.nickname, password: body.password })
  } else {
    try {
      res = await request<Envelope<CreatedUser>>('/v1/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
    } catch (e) {
      throw toAuthError(e, 'EMAIL_ALREADY_EXISTS', 409)
    }
  }
  if (!res.success) throw new AuthError(res.error.code, res.error.message)
  return login({ email: body.email, password: body.password })
}

export async function login(body: LoginRequest): Promise<LoginData> {
  let res: Envelope<LoginData>
  if (useMock) {
    res = await mockLogin(body)
  } else {
    try {
      res = await withSessionLock(() =>
        request<Envelope<LoginData>>('/v1/sessions', {
          method: 'POST',
          credentials: 'include',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
        }),
      )
    } catch (e) {
      throw toAuthError(e, 'INVALID_CREDENTIALS', 401)
    }
  }
  if (!res.success) throw new AuthError(res.error.code, res.error.message)
  return res.data
}

export async function revokeSession(sessionId: string) {
  await withSessionLock(() =>
    request<void>('/v1/sessions/logout', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId }),
    }),
  )
}

/**
 * 회원 탈퇴: DELETE /api/v1/users/me (204). 비밀번호로 본인을 다시 확인한다.
 * 서버가 체크리스트 기록과 로그인 세션을 지우고 refresh 쿠키를 만료한다.
 */
export async function withdraw(accessToken: string, password: string): Promise<void> {
  if (useMock) {
    await new Promise((r) => setTimeout(r, 400))
    if (!password) throw new AuthError('INVALID_CREDENTIALS', '비밀번호가 맞지 않아요.')
    return
  }
  try {
    // 세션 잠금을 잡지 않는다: 토큰이 만료되면 request 가 refreshSession 으로 같은 잠금을 요청하므로
    // 여기서 잡으면 서로 기다리며 멈춘다.
    await request<void>('/v1/users/me', {
      method: 'DELETE',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${accessToken}` },
      body: JSON.stringify({ password }),
    })
  } catch (e) {
    if (e instanceof ApiError && e.code === 'INVALID_CREDENTIALS')
      throw new AuthError('INVALID_CREDENTIALS', '비밀번호가 맞지 않아요.')
    throw e
  }
}

export { clearSession, loadSession, saveSession, type Session } from './session'
